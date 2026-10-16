import { afterEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { createImageDocument, identityMatrix } from '@image-editor/core';
import type { AffineMatrix } from '@image-editor/core';
import { createEditorController } from '@image-editor/browser';
import { createSelectionOverlay } from '../src/selection.js';
import { bindRectangleResize } from '../src/resize.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    uiPointer(action: 'down' | 'move' | 'up' | 'release', x?: number, y?: number): Promise<void>;
  }
}

const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  await commands.uiPointer('release');
});

async function fixture(transform = identityMatrix()) {
  const root = document.createElement('div');
  root.innerHTML = '<canvas data-preview></canvas><svg></svg>';
  document.body.append(root);
  const canvas = root.querySelector('canvas')!;
  const svg = root.querySelector('svg')!;
  canvas.style.cssText = svg.style.cssText = 'position: fixed; left: 30px; top: 30px; width: 400px; height: 320px;';
  const bitmap = await createImageBitmap(new ImageData(100, 80));
  const editor = createEditorController(createImageDocument({ id: 'source', width: 100, height: 80 }, {}, [{
    type: 'rectangle', id: 'rect', rect: { x: 10, y: 10, width: 30, height: 20 }, transform, opacity: 1,
    fill: { r: 255, g: 0, b: 0, a: 1 }, stroke: null,
  }]), bitmap);
  editor.selectAnnotation('rect');
  let viewport: AffineMatrix = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
  const overlay = createSelectionOverlay(svg);
  const update = () => overlay(editor.state.document, editor.state.selectedAnnotationId, viewport, { width: 200, height: 160 });
  const unsubscribe = editor.subscribe(update);
  update();
  const errors: unknown[] = [];
  let pointerId = -1;
  svg.addEventListener('pointerdown', event => { pointerId = event.pointerId; });
  const binding = bindRectangleResize(svg, editor, () => viewport, error => errors.push(error));
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    binding.dispose();
    unsubscribe();
    editor.dispose();
    bitmap.close();
    root.remove();
  }
  cleanup.push(dispose);
  return { editor, svg, binding, errors, dispose, get pointerId() { return pointerId; }, setViewport(value: AffineMatrix) { viewport = value; update(); } };
}

describe('rectangle corner resizing', () => {
  it('uses live drafts and the final release coordinates for one undoable resize and PNG export', async () => {
    const { editor, errors } = await fixture();
    const original = editor.state.document;
    await commands.uiPointer('down', 160, 120);
    expect(editor.state.isTransactionActive).toBe(true);
    expect(editor.state.isDraggingAnnotation).toBe(false);
    await commands.uiPointer('move', 180, 140);
    expect(editor.state.document.annotations[0]).toMatchObject({ rect: { x: 10, y: 10, width: 35, height: 25 } });
    await commands.uiPointer('up', 200, 160);
    expect(editor.state.document.annotations[0]).toMatchObject({ rect: { x: 10, y: 10, width: 40, height: 30 } });
    const resized = editor.state.document;
    const png = await createImageBitmap(await editor.exportPng());
    try {
      const target = document.createElement('canvas');
      target.width = png.width;
      target.height = png.height;
      const context = target.getContext('2d')!;
      context.drawImage(png, 0, 0);
      expect(Array.from(context.getImageData(45, 35, 1, 1).data)).toEqual([255, 0, 0, 255]);
    } finally { png.close(); }
    expect(editor.undo().document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    expect(editor.redo().document).toBe(resized);
    expect(errors).toEqual([]);
  });

  it('keeps the opposite corner fixed for the other three handles', async () => {
    for (const [startX, startY, expected] of [
      [40, 40, { x: 20, y: 15, width: 20, height: 15 }],
      [160, 40, { x: 10, y: 15, width: 40, height: 15 }],
      [40, 120, { x: 20, y: 10, width: 20, height: 25 }],
    ] as const) {
      const { editor, errors, dispose } = await fixture();
      await commands.uiPointer('down', startX, startY);
      await commands.uiPointer('up', startX + 40, startY + 20);
      expect(editor.state.document.annotations[0]).toMatchObject({ rect: expected });
      expect(errors).toEqual([]);
      dispose();
    }
  });

  it('maps pointer displacement through rotated, reflected, and non-uniform annotation coordinates', async () => {
    for (const [transform, startX, endX] of [
      [{ a: 0, b: 1, c: -2, d: 0, e: 100, f: 0 }, 160, 120],
      [{ a: 0, b: 1, c: 2, d: 0, e: 0, f: 0 }, 240, 280],
    ] as const) {
      const { editor, errors, dispose } = await fixture(transform);
      await commands.uiPointer('down', startX, 160);
      await commands.uiPointer('up', endX, 180);
      expect(editor.state.document.annotations[0]).toMatchObject({ rect: { x: 10, y: 10, width: 35, height: 25 }, transform });
      expect(errors).toEqual([]);
      dispose();
    }
  });

  it('prevents corner crossing and preserves redo for a click or an exact return to the starting size', async () => {
    const { editor, errors } = await fixture();
    editor.updateGeometry({ flipX: true });
    const original = editor.undo().document;
    await commands.uiPointer('down', 44, 44);
    await commands.uiPointer('up', 44, 44);
    expect(editor.state.document).toBe(original);
    expect(editor.state.canRedo).toBe(true);
    await commands.uiPointer('down', 40, 40);
    await commands.uiPointer('move', 180, 140);
    expect(editor.state.document.annotations[0]).toMatchObject({ rect: { x: 39, y: 29, width: 1, height: 1 } });
    await commands.uiPointer('up', 40, 40);
    expect(editor.state.document).toBe(original);
    expect(editor.state.canRedo).toBe(true);
    expect(errors).toEqual([]);
  });

  it.each(['Escape', 'pointercancel', 'lost capture', 'blur', 'dispose'])('rolls back the draft and preserves redo on %s', async reason => {
    const state = await fixture();
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;
    await commands.uiPointer('down', 160, 120);
    await commands.uiPointer('move', 180, 140);
    if (reason === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    else if (reason === 'pointercancel') state.svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: state.pointerId }));
    else if (reason === 'lost capture') {
      state.svg.releasePointerCapture(state.pointerId);
      await commands.uiPointer('move', 182, 142);
    } else if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    else state.binding.dispose();
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.isTransactionActive).toBe(false);
    expect(state.editor.state.canRedo).toBe(true);
    expect(state.errors).toEqual([]);
  });

  it('cancels on coordinate changes and cannot finalize a replacement transaction', async () => {
    const state = await fixture();
    const original = state.editor.state.document;
    await commands.uiPointer('down', 160, 120);
    await commands.uiPointer('move', 180, 140);
    state.setViewport(identityMatrix());
    await commands.uiPointer('up', 200, 160);
    expect(state.editor.state.document).toBe(original);
    state.setViewport({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 });
    await commands.uiPointer('down', 160, 120);
    state.editor.cancelTransaction();
    state.editor.beginTransaction();
    const replacement = state.editor.updateGeometry({ flipX: true });
    await commands.uiPointer('up', 200, 160);
    expect(state.editor.state).toBe(replacement);
    state.editor.cancelTransaction();
    expect(state.errors).toEqual([]);
  });
});
