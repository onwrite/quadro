import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createImageDocument, identityMatrix, multiplyMatrices, rotationMatrix, scaleMatrix,
  transformPoint, translationMatrix,
} from '@onwrite/quadro-core';
import type { AffineMatrix, Annotation, RectangleAnnotation } from '@onwrite/quadro-core';
import { createEditorController } from '../src/index.js';
import type { EditorState } from '../src/index.js';

const red = { r: 255, g: 0, b: 0, a: 1 };
const cleanup: (() => void)[] = [];

afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.unstubAllGlobals();
});

function box(id = 'box'): RectangleAnnotation {
  return {
    type: 'rectangle', id, rect: { x: 2, y: 2, width: 4, height: 4 },
    transform: identityMatrix(), opacity: 1, fill: red, stroke: null,
  };
}

async function fixture(annotations: readonly Annotation[] = [box()]) {
  const target = document.createElement('canvas');
  target.width = 100;
  target.height = 80;
  const bitmap = await createImageBitmap(target);
  const scene = createImageDocument({ id: 'original', width: 100, height: 80 }, {}, annotations);
  const editor = createEditorController(scene, bitmap);
  cleanup.push(() => bitmap.close(), () => editor.dispose());
  return { editor, target, bitmap };
}

function animationFrames() {
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id));
  return {
    pending,
    flush(): void {
      for (const [id, callback] of [...pending]) if (pending.delete(id)) callback(performance.now());
    },
  };
}

function pixel(target: HTMLCanvasElement, x: number, y: number): number[] {
  return Array.from(target.getContext('2d')!.getImageData(x, y, 1, 1).data);
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const target = document.createElement('canvas');
    target.width = bitmap.width;
    target.height = bitmap.height;
    target.getContext('2d')!.drawImage(bitmap, 0, 0);
    return target;
  } finally {
    bitmap.close();
  }
}

describe('annotation selection and dragging', () => {
  it('publishes runtime selection without editing the document, discarding redo, or scheduling previews', async () => {
    const frames = animationFrames();
    const { editor, target } = await fixture();
    editor.updateGeometry({ flipX: true });
    const start = editor.undo();
    editor.setPreview(target);
    frames.flush();
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const selected = editor.selectAnnotation('box');
    expect(selected.document).toBe(start.document);
    expect(selected.selectedAnnotationId).toBe('box');
    expect(Object.isFrozen(selected)).toBe(true);
    expect(editor.selectAnnotation('box')).toBe(selected);
    expect(() => editor.selectAnnotation('missing')).toThrow(RangeError);
    expect(editor.state).toBe(selected);
    const cleared = editor.selectAnnotation(null);
    expect(cleared.selectedAnnotationId).toBeNull();
    expect(cleared.canUndo).toBe(false);
    expect(cleared.canRedo).toBe(true);
    expect(observed).toEqual([selected, cleared]);
    expect(frames.pending.size).toBe(0);
    expect(Object.hasOwn(cleared.document, 'selectedAnnotationId')).toBe(false);
  });

  it('picks the topmost painted node, clears selection on a miss, and adds no history for a click', async () => {
    const { editor } = await fixture([box('back'), box('front')]);
    const start = editor.state.document;
    const picked = editor.beginAnnotationDrag({ x: 3, y: 3 });
    expect(picked.selectedAnnotationId).toBe('front');
    expect(picked.isDraggingAnnotation).toBe(true);
    expect(picked.isTransactionActive).toBe(true);
    expect(picked.document).toBe(start);
    const clicked = editor.commitTransaction();
    expect(clicked.isDraggingAnnotation).toBe(false);
    expect(clicked.isTransactionActive).toBe(false);
    expect(clicked.selectedAnnotationId).toBe('front');
    expect(clicked.canUndo).toBe(false);
    const missed = editor.beginAnnotationDrag({ x: 30, y: 30 });
    expect(missed.selectedAnnotationId).toBeNull();
    expect(missed.isDraggingAnnotation).toBe(false);
    expect(missed.isTransactionActive).toBe(false);
    expect(missed.document).toBe(start);
    editor.beginAnnotationDrag({ x: 6.5, y: 4 }, { tolerance: 1 });
    expect(editor.state.selectedAnnotationId).toBe('front');
    editor.cancelTransaction();
  });

  it.each<AffineMatrix>([
    multiplyMatrices(translationMatrix(7, 11), multiplyMatrices(rotationMatrix(-0.3), scaleMatrix(-3, 2))),
    { a: 2, b: 0.5, c: 1, d: 3, e: -20, f: 30 },
  ])('translates a rotated node in output space under viewport %j, preserving its linear transform', async (viewport) => {
    const annotation = {
      ...box(), transform: multiplyMatrices(translationMatrix(25, 20), multiplyMatrices(rotationMatrix(0.4), scaleMatrix(2, 0.5))),
    };
    const { editor } = await fixture([annotation]);
    editor.updateGeometry({ crop: { x: 10, y: 5, width: 70, height: 60 }, flipX: true, rotation: 0.2 });
    const start = editor.state.document;
    const transform = start.annotations[0]!.transform;
    const origin = transformPoint(transformPoint({ x: 4, y: 4 }, transform), viewport);
    const matrix = new DOMMatrix([viewport.a, viewport.b, viewport.c, viewport.d, viewport.e, viewport.f]);
    editor.beginAnnotationDrag(origin, { outputToCanvas: matrix });
    matrix.a = 100;
    matrix.e = 1e6;
    const moved = editor.updateAnnotationDrag({
      x: origin.x + viewport.a * 3 - viewport.c * 2,
      y: origin.y + viewport.b * 3 - viewport.d * 2,
    });
    const actual = moved.document.annotations[0]!.transform;
    expect([actual.a, actual.b, actual.c, actual.d]).toEqual([transform.a, transform.b, transform.c, transform.d]);
    expect(actual.e).toBeCloseTo(transform.e + 3, 10);
    expect(actual.f).toBeCloseTo(transform.f - 2, 10);
    const committed = editor.commitTransaction();
    expect(editor.undo().document).toBe(start);
    expect(editor.redo().document).toBe(committed.document);
  });

  it('derives every update from the original node and preserves redo when a drag returns to its origin', async () => {
    const { editor } = await fixture();
    const next = editor.updateAnnotation({ ...box(), opacity: 0.5 });
    const start = editor.undo().document;
    const origin = { x: 3, y: 3 };
    editor.beginAnnotationDrag(origin);
    origin.x = 999;
    for (const x of [3.1, 4.7, 3.2, 5.4, 3]) editor.updateAnnotationDrag({ x, y: 3 });
    expect(editor.state.document.annotations).toEqual(start.annotations);
    const ended = editor.commitTransaction();
    expect(ended.document).toBe(start);
    expect(ended.canUndo).toBe(false);
    expect(ended.canRedo).toBe(true);
    expect(ended.selectedAnnotationId).toBe('box');
    expect(editor.redo().document).toBe(next.document);
  });

  it('rejects invalid starts and moves atomically and prevents competing edits during a drag', async () => {
    const { editor } = await fixture();
    const selected = editor.selectAnnotation('box');
    for (const command of [
      () => editor.beginAnnotationDrag({ x: NaN, y: 3 }),
      () => editor.beginAnnotationDrag({ x: 3, y: 3 }, { outputToCanvas: scaleMatrix(0) }),
      () => editor.beginAnnotationDrag({ x: 3, y: 3 }, { tolerance: -1 }),
      () => editor.updateAnnotationDrag({ x: 3, y: 3 }),
    ]) {
      expect(command).toThrow();
      expect(editor.state).toBe(selected);
    }
    editor.beginTransaction();
    const transaction = editor.state;
    expect(() => editor.beginAnnotationDrag({ x: 3, y: 3 })).toThrow('active history transaction');
    expect(editor.state).toBe(transaction);
    editor.cancelTransaction();
    const draft = editor.beginAnnotationDrag({ x: 0.75, y: 0.75 }, { outputToCanvas: scaleMatrix(0.25) });
    const listener = vi.fn();
    editor.subscribe(listener);
    for (const command of [
      () => editor.updateAnnotationDrag({ x: Infinity, y: 3 }),
      () => editor.updateAnnotationDrag({ x: Number.MAX_VALUE, y: 3 }),
      () => editor.updateGeometry({ flipX: true }),
      () => editor.addAnnotation(box('other')),
      () => editor.updateAnnotation({ ...box(), opacity: 0.5 }),
      () => editor.removeAnnotation('box'),
      () => editor.reorderAnnotation('box', 0),
      () => editor.selectAnnotation(null),
      () => editor.beginAnnotationDrag({ x: 3, y: 3 }),
      editor.undo,
    ]) {
      expect(command).toThrow();
      expect(editor.state).toBe(draft);
    }
    expect(listener).not.toHaveBeenCalled();
    editor.cancelTransaction();
  });

  it('coalesces live move pixels, undoes a whole drag, and cancels without changing a captured PNG or redo', async () => {
    const frames = animationFrames();
    const { editor, target } = await fixture();
    editor.setPreview(target);
    frames.flush();
    const original = editor.state.document;
    editor.beginAnnotationDrag({ x: 3, y: 3 });
    editor.updateAnnotationDrag({ x: 7, y: 3 });
    editor.updateAnnotationDrag({ x: 8, y: 3 });
    expect(frames.pending.size).toBe(1);
    frames.flush();
    expect(pixel(target, 3, 3)).toEqual([0, 0, 0, 0]);
    expect(pixel(target, 8, 3)).toEqual([255, 0, 0, 255]);
    editor.commitTransaction();
    expect(editor.undo().document).toBe(original);
    frames.flush();
    expect(pixel(target, 3, 3)).toEqual([255, 0, 0, 255]);
    expect(pixel(target, 8, 3)).toEqual([0, 0, 0, 0]);
    editor.beginAnnotationDrag({ x: 3, y: 3 });
    editor.updateAnnotationDrag({ x: 8, y: 3 });
    const exporting = editor.exportPng();
    const canceled = editor.cancelTransaction();
    expect(canceled.document).toBe(original);
    expect(canceled.canRedo).toBe(true);
    expect(canceled.isDraggingAnnotation).toBe(false);
    frames.flush();
    const exported = await decode(await exporting);
    expect(pixel(exported, 8, 3)).toEqual([255, 0, 0, 255]);
    expect(pixel(target, 8, 3)).toEqual([0, 0, 0, 0]);
    expect(editor.redo().document.annotations[0]!.transform.e).toBe(5);
  });

  it('clears selection when its id disappears without restoring selection through document undo', async () => {
    const { editor } = await fixture();
    editor.selectAnnotation('box');
    expect(editor.removeAnnotation('box').selectedAnnotationId).toBeNull();
    expect(editor.undo().selectedAnnotationId).toBeNull();
    editor.selectAnnotation('box');
    expect(editor.updateGeometry({ crop: { x: 50, y: 50, width: 10, height: 10 } }).selectedAnnotationId).toBe('box');
    editor.undo();
    editor.beginTransaction();
    editor.addAnnotation(box('temporary'));
    editor.selectAnnotation('temporary');
    expect(editor.cancelTransaction().selectedAnnotationId).toBeNull();
  });

  it('publishes subscriber-triggered drag completion after the draft and leaves no active drag', async () => {
    const { editor } = await fixture();
    editor.beginAnnotationDrag({ x: 3, y: 3 });
    editor.subscribe((state) => {
      if (state.isDraggingAnnotation) editor.commitTransaction();
    });
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const draft = editor.updateAnnotationDrag({ x: 8, y: 3 });
    expect(observed).toEqual([draft, editor.state]);
    expect(draft.isDraggingAnnotation).toBe(true);
    expect(editor.state.isDraggingAnnotation).toBe(false);
    expect(editor.state.isTransactionActive).toBe(false);
    expect(editor.state.document).toBe(draft.document);
    expect(() => editor.updateAnnotationDrag({ x: 9, y: 3 })).toThrow('No annotation drag');
  });

  it('rolls back an unfinished drag on disposal and retains a readable selection without closing the bitmap', async () => {
    const { editor, bitmap } = await fixture();
    const original = editor.state.document;
    editor.beginAnnotationDrag({ x: 3, y: 3 });
    editor.updateAnnotationDrag({ x: 8, y: 3 });
    editor.dispose();
    expect(editor.state.document).toBe(original);
    expect(editor.state.selectedAnnotationId).toBe('box');
    expect(editor.state.isDraggingAnnotation).toBe(false);
    expect(editor.state.isTransactionActive).toBe(false);
    expect(bitmap.width).toBe(100);
  });
});
