import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { createImageDocument, identityMatrix } from '@onwrite/quadro-core';
import { bindAnnotationPointerEvents, createEditorController } from '../src/index.js';
import type { AnnotationPointerOptions } from '../src/index.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    annotationPointer(action: 'move' | 'down' | 'up' | 'release', x?: number, y?: number, button?: 'left' | 'right'): Promise<void>;
  }
}

const cleanup: (() => void)[] = [];

afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  await commands.annotationPointer('release');
  await commands.annotationPointer('release', 0, 0, 'right');
});

async function fixture(options: AnnotationPointerOptions = {}, css = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 100;
  canvas.height = 80;
  canvas.dataset.pointerCanvas = '';
  canvas.style.cssText = `position: fixed; left: 30px; top: 30px; width: 200px; height: 160px; border: 4px solid black; padding: 8px; box-sizing: content-box; ${css}`;
  document.body.append(canvas);
  const bitmap = await createImageBitmap(new ImageData(100, 80));
  const editor = createEditorController(createImageDocument({ id: 'original', width: 100, height: 80 }, {}, [{
    type: 'rectangle', id: 'box', rect: { x: 20, y: 20, width: 20, height: 20 },
    transform: identityMatrix(), opacity: 1, fill: { r: 255, g: 0, b: 0, a: 1 }, stroke: null,
  }]), bitmap);
  const errors: unknown[] = [];
  let pointerId = -1;
  canvas.addEventListener('pointerdown', (event) => { pointerId = event.pointerId; });
  const binding = bindAnnotationPointerEvents(canvas, editor, { onError: (error) => errors.push(error), ...options });
  cleanup.push(() => canvas.remove(), () => bitmap.close(), () => editor.dispose(), () => binding.dispose());
  return { canvas, editor, binding, bitmap, errors, get pointerId() { return pointerId; } };
}

describe('annotation pointer bindings', () => {
  it('uses content-box bitmap coordinates and the final release position for one undoable native drag', async () => {
    const { canvas, editor, errors } = await fixture({}, 'box-sizing: border-box; width: 224px; height: 104px;');
    const original = editor.state.document;
    await commands.annotationPointer('down', 72, 42);
    expect(editor.state.selectedAnnotationId).toBe('box');
    expect(editor.state.isDraggingAnnotation).toBe(true);
    await commands.annotationPointer('move', 92, 52);
    expect(editor.state.document.annotations[0]!.transform.e).toBeCloseTo(10);
    expect(editor.state.document.annotations[0]!.transform.f).toBeCloseTo(10);
    await commands.annotationPointer('up', 112, 57);
    expect(editor.state.document.annotations[0]!.transform.e).toBeCloseTo(20);
    expect(editor.state.document.annotations[0]!.transform.f).toBeCloseTo(15);
    expect(editor.state.isDraggingAnnotation).toBe(false);
    const image = await createImageBitmap(await editor.exportPng());
    try {
      const target = document.createElement('canvas');
      target.width = image.width;
      target.height = image.height;
      target.getContext('2d')!.drawImage(image, 0, 0);
      expect(Array.from(target.getContext('2d')!.getImageData(45, 40, 1, 1).data)).toEqual([255, 0, 0, 255]);
      expect(Array.from(target.getContext('2d')!.getImageData(25, 25, 1, 1).data)).toEqual([0, 0, 0, 0]);
    } finally { image.close(); }
    expect(editor.undo().document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    expect(canvas.width).toBe(100);
    expect(errors).toEqual([]);
  });

  it('captures the active pointer outside the canvas and ignores other pointers and secondary buttons', async () => {
    const state = await fixture();
    await commands.annotationPointer('down', 72, 72, 'right');
    expect(state.editor.state.isTransactionActive).toBe(false);
    await commands.annotationPointer('up', 72, 72, 'right');
    state.canvas.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: false, pointerId: 50, button: 0 }));
    expect(state.editor.state.isTransactionActive).toBe(false);
    await commands.annotationPointer('down', 72, 72);
    expect(state.canvas.hasPointerCapture(state.pointerId)).toBe(true);
    const start = state.editor.state;
    state.canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: state.pointerId + 1, buttons: 1, clientX: 900 }));
    state.canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: state.pointerId + 1 }));
    document.body.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: state.pointerId, bubbles: true }));
    expect(state.editor.state).toBe(start);
    await commands.annotationPointer('move', 244, 72);
    expect(state.editor.state.document.annotations[0]!.transform.e).toBeCloseTo(86);
    await commands.annotationPointer('up', 244, 72);
    expect(state.editor.state.isDraggingAnnotation).toBe(false);
    expect(state.canvas.hasPointerCapture(state.pointerId)).toBe(false);
    expect(state.errors).toEqual([]);
  });

  it.each(['transform: scale(0.5);', 'scale: 0.5; translate: 1px 2px;'])('applies the preview transform while accounting for CSS %s', async (css) => {
    const { editor, errors } = await fixture({ getOutputToCanvas: () => ({ a: 0, b: 2, c: -2, d: 0, e: 120, f: 10 }) }, `${css} transform-origin: top left;`);
    // Content pixels are CSS-scaled back to one client pixel per bitmap pixel.
    await commands.annotationPointer('down', 66, 76);
    await commands.annotationPointer('up', 70, 82);
    const transform = editor.state.document.annotations[0]!.transform;
    expect(transform.e).toBeCloseTo(3);
    expect(transform.f).toBeCloseTo(-2);
    expect(editor.state.canUndo).toBe(true);
    expect(errors).toEqual([]);
  });

  it.each(['pointercancel', 'lostpointercapture', 'detach', 'Escape', 'page-prevented Escape', 'blur'])('cancels and preserves redo on %s', async (reason) => {
    const state = await fixture();
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;
    await commands.annotationPointer('down', 72, 72);
    await commands.annotationPointer('move', 92, 72);
    if (reason.endsWith('Escape')) {
      // Dialog libraries prevent Escape's default before the canvas's document listener runs, to stay open.
      if (reason !== 'Escape') window.addEventListener('keydown', event => event.preventDefault(), { capture: true, once: true });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    }
    else if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    else if (reason === 'pointercancel') state.canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: state.pointerId }));
    else if (reason === 'detach') {
      state.canvas.remove();
      await commands.annotationPointer('release');
    }
    else {
      state.canvas.releasePointerCapture(state.pointerId);
      await commands.annotationPointer('move', 94, 72);
    }
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.isDraggingAnnotation).toBe(false);
    expect(state.editor.state.canRedo).toBe(true);
    expect(state.canvas.hasPointerCapture(state.pointerId)).toBe(false);
    expect(state.errors).toEqual([]);
  });

  it('deselects on empty clicks, skips application-owned transactions, and never commits a replacement transaction', async () => {
    const { editor, errors } = await fixture();
    editor.selectAnnotation('box');
    const original = editor.state.document;
    await commands.annotationPointer('down', 180, 72);
    await commands.annotationPointer('up', 180, 72);
    expect(editor.state.selectedAnnotationId).toBeNull();
    expect(editor.state.document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    editor.beginTransaction();
    const foreign = editor.state;
    await commands.annotationPointer('down', 72, 72);
    expect(editor.state).toBe(foreign);
    await commands.annotationPointer('up', 72, 72);
    editor.cancelTransaction();
    await commands.annotationPointer('down', 72, 72);
    await commands.annotationPointer('move', 92, 72);
    editor.commitTransaction();
    editor.beginTransaction();
    const replacement = editor.updateGeometry({ flipY: true });
    await commands.annotationPointer('up', 94, 72);
    expect(editor.state).toBe(replacement);
    editor.cancelTransaction();
    expect(errors).toEqual([]);
  });

  it('releases ownership when a subscriber cancels pointer-down and starts its own transaction', async () => {
    const { editor, errors } = await fixture();
    let handled = false;
    editor.subscribe((state) => {
      if (state.isDraggingAnnotation && !handled) {
        handled = true;
        editor.cancelTransaction();
        editor.beginTransaction();
        editor.updateGeometry({ flipY: true });
      }
    });
    await commands.annotationPointer('down', 72, 72);
    const replacement = editor.state;
    expect(replacement.isTransactionActive).toBe(true);
    expect(replacement.isDraggingAnnotation).toBe(false);
    await commands.annotationPointer('up', 92, 72);
    expect(editor.state).toBe(replacement);
    editor.cancelTransaction();
    expect(errors).toEqual([]);
  });

  it.each(['open', 'closed'] as const)('handles lost capture and validates host transforms inside a %s shadow root', async (mode) => {
    const state = await fixture();
    const host = document.createElement('div');
    host.dataset.pointerCanvas = '';
    host.style.cssText = 'position: fixed; left: 30px; top: 30px; width: 224px; height: 184px;';
    state.canvas.removeAttribute('data-pointer-canvas');
    state.canvas.style.position = 'static';
    state.canvas.style.display = 'block';
    host.attachShadow({ mode }).append(state.canvas);
    document.body.append(host);
    cleanup.unshift(() => host.remove());
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;

    await commands.annotationPointer('down', 72, 72);
    await commands.annotationPointer('move', 92, 72);
    expect(state.canvas.hasPointerCapture(state.pointerId)).toBe(true);
    state.canvas.releasePointerCapture(state.pointerId);
    await commands.annotationPointer('move', 94, 72);
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.isDraggingAnnotation).toBe(false);
    expect(state.editor.state.canRedo).toBe(true);
    await commands.annotationPointer('up', 94, 72);
    expect(state.errors).toEqual([]);

    host.style.transform = 'rotate(10deg)';
    const bounds = host.getBoundingClientRect();
    await commands.annotationPointer('down', bounds.width / 2, bounds.height / 2);
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]).toBeInstanceOf(RangeError);
    expect(state.editor.state.document).toBe(original);
    await commands.annotationPointer('up', bounds.width / 2, bounds.height / 2);
  });

  it('cancels rather than jumping when bitmap dimensions, layout, or the viewport changes', async () => {
    const transform = new DOMMatrix();
    const { editor, canvas, errors } = await fixture({ getOutputToCanvas: () => transform });
    const original = editor.state.document;
    for (const change of [() => { canvas.width = 101; }, () => { canvas.style.width = '201px'; }, () => { transform.e = 10; }]) {
      await commands.annotationPointer('down', 72, 72);
      expect(editor.state.isDraggingAnnotation).toBe(true);
      change();
      await commands.annotationPointer('move', 92, 72);
      expect(editor.state.document).toBe(original);
      expect(editor.state.isDraggingAnnotation).toBe(false);
      await commands.annotationPointer('up', 92, 72);
      canvas.width = 100;
      canvas.style.width = '200px';
      transform.e = 0;
    }
    expect(errors).toEqual([]);
  });

  it('rolls back capture failure and reports unsupported coordinate mappings without leaving a transaction open', async () => {
    const { editor, canvas, errors } = await fixture();
    const original = editor.state.document;
    canvas.style.transform = 'rotate(10deg)';
    await commands.annotationPointer('down', 72, 72);
    expect(editor.state.document).toBe(original);
    expect(errors[0]).toBeInstanceOf(RangeError);
    await commands.annotationPointer('up', 72, 72);
    canvas.style.transform = 'none';
    editor.subscribe((state) => { if (state.isDraggingAnnotation) canvas.remove(); });
    await commands.annotationPointer('down', 72, 72);
    expect(editor.state.document).toBe(original);
    expect(editor.state.isTransactionActive).toBe(false);
    expect(errors).toHaveLength(2);
  });

  it('cancels on disposal, restores owned touch styles, removes listeners, and leaves the editor usable', async () => {
    const { editor, binding, canvas, bitmap, errors } = await fixture({}, 'touch-action: pan-y !important;');
    const original = editor.state.document;
    expect(canvas.style.touchAction).toBe('none');
    await commands.annotationPointer('down', 72, 72);
    await commands.annotationPointer('move', 92, 72);
    binding.dispose();
    binding.dispose();
    expect(editor.state.document).toBe(original);
    expect(canvas.style.touchAction).toBe('pan-y');
    expect(canvas.style.getPropertyPriority('touch-action')).toBe('important');
    await commands.annotationPointer('up', 92, 72);
    await commands.annotationPointer('down', 72, 72);
    expect(editor.state.isDraggingAnnotation).toBe(false);
    await commands.annotationPointer('up', 72, 72);
    editor.selectAnnotation('box');
    expect(bitmap.width).toBe(100);
    expect(errors).toEqual([]);
    const replacement = bindAnnotationPointerEvents(canvas, editor);
    canvas.style.touchAction = 'manipulation';
    replacement.dispose();
    expect(canvas.style.touchAction).toBe('manipulation');
  });
});
