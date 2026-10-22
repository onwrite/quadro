import { afterEach, describe, expect, it } from 'vitest';
import { createImageDocument, identityMatrix, invertMatrix, multiplyMatrices, planImageTransform, transformPoint } from '@onwrite/quadro-core';
import type { AffineMatrix, Point } from '@onwrite/quadro-core';
import { createEditorController } from '@onwrite/quadro-browser';
import { commands } from './browser-commands.js';
import { bindShapeDrawing } from '../src/drawing.js';
import type { DrawingTool } from '../src/drawing.js';

const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  await commands.uiPointer('release');
});

async function fixture(tool: DrawingTool = 'line') {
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
  let pointerId = -1;
  let pointerDown: Point = { x: 0, y: 0 };
  svg.addEventListener('pointerdown', event => {
    pointerId = event.pointerId;
    pointerDown = { x: event.clientX, y: event.clientY };
  });
  const binding = bindShapeDrawing(svg, editor, () => viewport, error => errors.push(error), () => {});
  binding.setTool(tool);
  cleanup.push(() => { binding.dispose(); editor.dispose(); bitmap.close(); root.remove(); });
  return { editor, svg, binding, errors, get pointerId() { return pointerId; }, get pointerDown() { return pointerDown; },
    setViewport(value: AffineMatrix) { viewport = value; } };
}

describe('moving while drawing', () => {
  it.each(['line', 'rectangle'] as const)('moves an existing %s without creating another shape or leaving the tool', async tool => {
    const { editor, binding, errors } = await fixture(tool);
    await commands.uiPointer('down', 40, 40);
    await commands.uiPointer('up', 160, 120);
    const drawn = editor.state.document;
    const shape = drawn.annotations[0]!;
    editor.selectAnnotation(null);
    await commands.uiPointer('down', 100, 80);
    await commands.uiPointer('move', 140, 100);
    expect(editor.state.document.annotations).toEqual([{ ...shape, transform: { ...shape.transform, e: 10, f: 5 } }]);
    await commands.uiPointer('up', 180, 120);
    const moved = editor.state.document;
    expect(moved.annotations).toEqual([{ ...shape, transform: { ...shape.transform, e: 20, f: 10 } }]);
    expect(editor.state.selectedAnnotationId).toBe(shape.id);
    expect(editor.state.isTransactionActive).toBe(false);
    expect(binding.tool).toBe(tool);
    expect(editor.undo().document).toBe(drawn);
    expect(editor.redo().document).toBe(moved);
    await commands.uiPointer('down', 280, 40);
    await commands.uiPointer('up', 320, 200);
    expect(editor.state.document.annotations).toHaveLength(2);
    expect(editor.undo().document).toBe(moved);
    expect(errors).toEqual([]);
  });

  it.each(['Escape', 'lost capture', 'viewport change'])('cancels a move and preserves redo on %s', async reason => {
    const state = await fixture('rectangle');
    await commands.uiPointer('down', 40, 40);
    await commands.uiPointer('up', 160, 120);
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;
    state.editor.selectAnnotation(null);
    await commands.uiPointer('down', 100, 80);
    await commands.uiPointer('move', 140, 100);
    expect(state.editor.state.isDraggingAnnotation).toBe(true);
    if (reason === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    else if (reason === 'lost capture') {
      state.svg.releasePointerCapture(state.pointerId);
      await commands.uiPointer('move', 142, 102);
    } else state.setViewport(identityMatrix());
    await commands.uiPointer('up', 180, 120);
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.selectedAnnotationId).toBe(null);
    expect(state.editor.state.isTransactionActive).toBe(false);
    expect(state.editor.state.isDraggingAnnotation).toBe(false);
    expect(state.editor.state.canRedo).toBe(true);
    expect(state.errors).toEqual([]);
  });
});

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
    expect(binding.tool).toBe('line');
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
    expect(state.binding.tool).toBe(reason === 'Escape' || reason === 'dispose' ? null : 'line');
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

describe('rectangle drawing', () => {
  it('previews at the pointer position, creates repeatedly, and keeps each rectangle in one undo step and PNG', async () => {
    const { editor, binding, errors } = await fixture('rectangle');
    const original = editor.state.document;
    await commands.uiPointer('down', 20, 40);
    expect(editor.state.document.annotations).toHaveLength(0);
    await commands.uiPointer('move', 100, 120);
    expect(editor.state.document.annotations[0]).toMatchObject({ type: 'rectangle', rect: { x: 5, y: 10, width: 20, height: 20 } });
    await commands.uiPointer('up', 180, 200);
    const first = editor.state.document;
    expect(first.annotations[0]).toMatchObject({ rect: { x: 5, y: 10, width: 40, height: 40 }, transform: identityMatrix() });
    expect(binding.tool).toBe('rectangle');
    const png = await createImageBitmap(await editor.exportPng());
    try {
      const target = document.createElement('canvas');
      target.width = png.width; target.height = png.height;
      const context = target.getContext('2d')!;
      context.drawImage(png, 0, 0);
      const alpha = context.getImageData(20, 20, 1, 1).data[3]!;
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(255);
      expect(context.getImageData(70, 60, 1, 1).data[3]).toBe(0);
    } finally { png.close(); }
    await commands.uiPointer('down', 240, 40);
    await commands.uiPointer('up', 360, 120);
    const second = editor.state.document;
    expect(second.annotations).toHaveLength(2);
    expect(second.annotations[1]).toMatchObject({ rect: { x: 60, y: 10, width: 30, height: 20 } });
    expect(editor.undo().document).toBe(first);
    expect(editor.undo().document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    expect(editor.redo().document).toBe(first);
    expect(editor.redo().document).toBe(second);
    expect(errors).toEqual([]);
  });

  it.each([
    [10, 10, 40, 30], [40, 30, 10, 10], [10, 30, 40, 10], [40, 10, 10, 30],
  ])('normalizes corners when dragging from (%s, %s) to (%s, %s)', async (x1, y1, x2, y2) => {
    const { editor, errors } = await fixture('rectangle');
    await commands.uiPointer('down', x1 * 4, y1 * 4);
    await commands.uiPointer('up', x2 * 4, y2 * 4);
    expect(editor.state.document.annotations[0]).toMatchObject({ type: 'rectangle',
      rect: { x: 10, y: 10, width: 30, height: 20 } });
    expect(errors).toEqual([]);
  });

  it('ignores zero-area and tiny drags and preserves redo when returning to the origin', async () => {
    const { editor, errors } = await fixture('rectangle');
    editor.updateGeometry({ flipX: true });
    const original = editor.undo().document;
    for (const [x, y] of [[120, 80], [40, 160], [41, 81]]) {
      await commands.uiPointer('down', 40, 80);
      await commands.uiPointer('move', x, y);
      expect(editor.state.document.annotations).toHaveLength(0);
      await commands.uiPointer('up', x, y);
      expect(editor.state.document).toBe(original);
      expect(editor.state.canRedo).toBe(true);
    }
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    expect(editor.state.document.annotations).toHaveLength(1);
    await commands.uiPointer('up', 40, 80);
    expect(editor.state.document).toBe(original);
    expect(editor.state.canRedo).toBe(true);
    expect(errors).toEqual([]);
  });

  it('clamps rectangle creation at image edges and switches tools without finishing an old draft', async () => {
    const { editor, binding, errors } = await fixture('rectangle');
    await commands.uiPointer('down', 360, 280);
    await commands.uiPointer('up', 440, 360);
    expect(editor.state.document.annotations[0]).toMatchObject({ rect: { x: 90, y: 70, width: 10, height: 10 } });
    const original = editor.state.document;
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    binding.setTool('line');
    await commands.uiPointer('up', 200, 180);
    expect(editor.state.document).toBe(original);
    expect(binding.tool).toBe('line');
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('up', 200, 160);
    expect(editor.state.document.annotations).toHaveLength(2);
    expect(editor.state.document.annotations[1]!.type).toBe('line');
    expect(errors).toEqual([]);
  });

  it.each(['Escape', 'lost capture', 'viewport change'])('cancels rectangle drafts without losing redo on %s', async reason => {
    const state = await fixture('rectangle');
    state.editor.updateGeometry({ flipX: true });
    const original = state.editor.undo().document;
    await commands.uiPointer('down', 40, 80);
    await commands.uiPointer('move', 160, 160);
    expect(state.editor.state.document.annotations).toHaveLength(1);
    if (reason === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    else if (reason === 'lost capture') {
      state.svg.releasePointerCapture(state.pointerId);
      await commands.uiPointer('move', 162, 162);
    } else state.setViewport(identityMatrix());
    await commands.uiPointer('up', 200, 180);
    expect(state.editor.state.document).toBe(original);
    expect(state.editor.state.canRedo).toBe(true);
    expect(state.editor.state.isTransactionActive).toBe(false);
    expect(state.errors).toEqual([]);
  });
});
