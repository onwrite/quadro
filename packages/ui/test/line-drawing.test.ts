import { afterEach, describe, expect, it } from 'vitest';
import { createImageDocument, identityMatrix, invertMatrix, multiplyMatrices, planImageTransform, transformPoint } from '@image-editor/core';
import type { AffineMatrix, Point } from '@image-editor/core';
import { createEditorController } from '@image-editor/browser';
import { commands } from './browser-commands.js';
import { bindLineDrawing } from '../src/line-drawing.js';

const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  await commands.uiPointer('release');
});

async function fixture() {
  const root = document.createElement('div');
  root.innerHTML = '<canvas data-preview></canvas><svg></svg>';
  document.body.append(root);
  const canvas = root.querySelector('canvas')!;
  const svg = root.querySelector('svg')!;
  canvas.style.cssText = svg.style.cssText = 'position: fixed; left: 30px; top: 30px; width: 400px; height: 320px; touch-action: none;';
  svg.style.pointerEvents = 'all';
  svg.setAttribute('viewBox', '0 0 200 160');
  svg.setAttribute('preserveAspectRatio', 'none');
  const bitmap = await createImageBitmap(new ImageData(100, 80));
  const editor = createEditorController(createImageDocument({ id: 'draw', width: 100, height: 80 }), bitmap);
  let viewport: AffineMatrix = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
  const errors: unknown[] = [];
  const modes: boolean[] = [];
  let pointerId = -1;
  let pointerDown: Point = { x: 0, y: 0 };
  svg.addEventListener('pointerdown', event => {
    pointerId = event.pointerId;
    pointerDown = { x: event.clientX, y: event.clientY };
  });
  const binding = bindLineDrawing(svg, editor, () => viewport, error => errors.push(error), enabled => modes.push(enabled));
  binding.setEnabled(true);
  cleanup.push(() => { binding.dispose(); editor.dispose(); bitmap.close(); root.remove(); });
  return { editor, svg, binding, errors, modes, get pointerId() { return pointerId; }, get pointerDown() { return pointerDown; },
    setViewport(value: AffineMatrix) { viewport = value; } };
}

describe('line drawing', () => {
  it('previews a valid draft, uses the release position, and keeps repeated lines in separate undo steps', async () => {
    const { editor, binding, errors } = await fixture();
    const original = editor.state.document;
    await commands.uiPointer('down', 40, 80);
    expect(editor.state.isTransactionActive).toBe(true);
    expect(editor.state.document.annotations).toHaveLength(0);
    await commands.uiPointer('move', 120, 120);
    expect(editor.state.document.annotations[0]).toMatchObject({ type: 'line', start: { x: 10, y: 20 }, end: { x: 30, y: 30 } });
    expect(editor.state.selectedAnnotationId).toBe(editor.state.document.annotations[0]!.id);
    await commands.uiPointer('up', 200, 160);
    const first = editor.state.document;
    expect(first.annotations[0]).toMatchObject({ end: { x: 50, y: 40 }, transform: identityMatrix() });
    expect(binding.isEnabled).toBe(true);
    const png = await createImageBitmap(await editor.exportPng());
    try {
      const canvas = document.createElement('canvas');
      canvas.width = png.width; canvas.height = png.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(png, 0, 0);
      expect(context.getImageData(30, 30, 1, 1).data[3]).toBeGreaterThan(0);
      expect(context.getImageData(5, 5, 1, 1).data[3]).toBe(0);
    } finally { png.close(); }
    await commands.uiPointer('down', 280, 40);
    await commands.uiPointer('up', 320, 200);
    const second = editor.state.document;
    expect(second.annotations).toHaveLength(2);
    expect(second.annotations[1]).toMatchObject({ start: { x: 70, y: 10 }, end: { x: 80, y: 50 } });
    expect(editor.undo().document).toBe(first);
    expect(editor.undo().document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    expect(editor.redo().document).toBe(first);
    expect(editor.redo().document).toBe(second);
    expect(errors).toEqual([]);
  });

  it('ignores jitter and returning drags, deselects empty clicks, and restores selection only when canceled', async () => {
    const { editor, errors } = await fixture();
    editor.addAnnotation({ type: 'rectangle', id: 'existing', transform: identityMatrix(), opacity: 1,
      rect: { x: 50, y: 40, width: 20, height: 20 }, fill: { r: 20, g: 30, b: 40, a: 1 }, stroke: null });
    editor.selectAnnotation('existing');
    editor.updateGeometry({ flipX: true });
    const original = editor.undo().document;
    for (const draft of [false, true]) {
      await commands.uiPointer('down', 40, 80);
      if (draft) await commands.uiPointer('move', 160, 160);
      await commands.uiPointer('up', 41, 81);
      expect(editor.state.document).toBe(original);
      expect(editor.state.selectedAnnotationId).toBe(null);
      expect(editor.state.isTransactionActive).toBe(false);
      expect(editor.state.canRedo).toBe(true);
    }
    await commands.uiPointer('down', 240, 200); // Click the existing rectangle's fill.
    await commands.uiPointer('up', 240, 200);
    expect(editor.state.selectedAnnotationId).toBe('existing');
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    window.dispatchEvent(new Event('blur'));
    await commands.uiPointer('release');
    expect(editor.state.document).toBe(original);
    expect(editor.state.selectedAnnotationId).toBe('existing');
    expect(editor.state.canRedo).toBe(true);
    expect(errors).toEqual([]);
  });

  it('maps high-density, zoomed drawing through a rotated crop and clamps release to the image footprint', async () => {
    const state = await fixture();
    state.editor.updateGeometry({ crop: { x: 10, y: 5, width: 60, height: 40 }, rotation: Math.PI / 4,
      flipX: true, outputSize: { width: 160, height: 120 } });
    state.svg.setAttribute('viewBox', '0 0 400 320');
    const viewport = { a: 2, b: 0, c: 0, d: 2, e: 20, f: 20 };
    state.setViewport(viewport);
    const plan = planImageTransform(state.editor.state.document);
    const screen = multiplyMatrices(state.svg.getScreenCTM()!, multiplyMatrices(viewport, plan.sourceToOutput));
    const bounds = state.svg.getBoundingClientRect();
    function position(point: Point): Point {
      const mapped = transformPoint(point, screen);
      return { x: mapped.x - bounds.left, y: mapped.y - bounds.top };
    }
    const original = state.editor.state.document;
    await commands.uiPointer('down', 1, 1); // Outside the rotated image footprint.
    await commands.uiPointer('up', 5, 5);
    expect(state.editor.state.document).toBe(original);
    const start = position({ x: 20, y: 15 });
    const end = position({ x: 80, y: 50 });
    await commands.uiPointer('down', start.x, start.y);
    await commands.uiPointer('up', end.x, end.y);
    const line = state.editor.state.document.annotations[0]!;
    if (line.type !== 'line') throw new Error('Expected a drawn line.');
    const sourceStart = transformPoint(line.start, plan.outputToSource);
    const sourceEnd = transformPoint(line.end, plan.outputToSource);
    // Native Firefox/WebKit mouse events round fractional screen coordinates.
    const expectedStart = transformPoint(state.pointerDown, invertMatrix(screen));
    expect(sourceStart.x).toBeCloseTo(expectedStart.x); expect(sourceStart.y).toBeCloseTo(expectedStart.y);
    expect(sourceEnd.x).toBeCloseTo(70); expect(sourceEnd.y).toBeCloseTo(45);
    expect(state.errors).toEqual([]);
  });

  it.each(['Escape', 'pointercancel', 'lost capture', 'blur', 'viewport change', 'dispose'])('discards its draft and preserves redo on %s', async reason => {
    const state = await fixture();
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    expect(state.editor.state.document.annotations).toHaveLength(1);
    if (reason === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    else if (reason === 'pointercancel') state.svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: state.pointerId }));
    else if (reason === 'lost capture') {
      state.svg.releasePointerCapture(state.pointerId);
      await commands.uiPointer('move', 162, 162);
    } else if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    else if (reason === 'dispose') state.binding.dispose();
    else state.setViewport(identityMatrix());
    await commands.uiPointer('up', 200, 180);
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.isTransactionActive).toBe(false);
    expect(state.editor.state.canRedo).toBe(true);
    expect(state.binding.isEnabled).toBe(reason !== 'Escape' && reason !== 'dispose');
    expect(state.errors).toEqual([]);
  });

  it('cannot update or finish a replacement transaction after its own draft is canceled', async () => {
    const { editor, errors } = await fixture();
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    editor.cancelTransaction();
    editor.beginTransaction();
    const replacement = editor.updateGeometry({ flipX: true });
    await commands.uiPointer('up', 200, 180);
    expect(editor.state).toBe(replacement);
    editor.cancelTransaction();
    expect(errors).toEqual([]);
  });
});
