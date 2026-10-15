import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImageDocument, translationMatrix } from '@image-editor/core';
import type { Annotation, RectangleAnnotation } from '@image-editor/core';
import { createEditorController } from '../src/index.js';
import type { CanvasTarget, EditorControllerOptions, EditorState } from '../src/index.js';

const red = [255, 0, 0, 255];
const blue = [0, 0, 255, 255];
const clear = [0, 0, 0, 0];
const cleanup: (() => void)[] = [];

afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.unstubAllGlobals();
});

function canvas(width = 2, height = 1): HTMLCanvasElement {
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  return target;
}

function pixels(target: CanvasTarget): number[][] {
  const context = 'convertToBlob' in target
    ? target.getContext('2d')
    : target.getContext('2d');
  if (context === null) throw new Error('Test requires Canvas 2D.');
  const data = context.getImageData(0, 0, target.width, target.height).data;
  return Array.from({ length: data.length / 4 }, (_, index) => Array.from(data.slice(index * 4, index * 4 + 4)));
}

async function fixture(options: EditorControllerOptions = {}, annotations: readonly Annotation[] = []) {
  const source = canvas();
  source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray([...red, ...blue]), 2, 1), 0, 0);
  const bitmap = await createImageBitmap(source);
  const document = createImageDocument({ id: 'original', width: 2, height: 1 }, {}, annotations);
  const editor = createEditorController(document, bitmap, options);
  cleanup.push(() => bitmap.close(), () => editor.dispose());
  return { editor, bitmap };
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const target = canvas(bitmap.width, bitmap.height);
    target.getContext('2d')!.drawImage(bitmap, 0, 0);
    return target;
  } finally {
    bitmap.close();
  }
}

function animationFrames() {
  let nextId = 0;
  const pending = new Map<number, FrameRequestCallback>();
  const cancelled: number[] = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    pending.delete(id);
    cancelled.push(id);
  });
  return {
    pending, cancelled,
    flush(): void {
      for (const [id, callback] of [...pending]) {
        if (pending.delete(id)) callback(performance.now());
      }
    },
  };
}

function box(id: string): RectangleAnnotation {
  return {
    type: 'rectangle', id, rect: { x: 0, y: 0, width: 1, height: 1 },
    transform: translationMatrix(0, 0), opacity: 1,
    fill: { r: 0, g: 255, b: 0, a: 1 }, stroke: null,
  };
}

describe('Editor controller', () => {
  it('commits annotation commands, coalesces their previews, and exports undo/redo painter order', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const first = box('first');
    editor.addAnnotation(first);
    const blueBox = { ...first, fill: { r: 0, g: 0, b: 255, a: 1 } };
    const updated = editor.updateAnnotation(blueBox);
    expect(editor.updateAnnotation(blueBox)).toBe(updated);
    expect(observed).toHaveLength(2);
    editor.addAnnotation({ ...box('second'), fill: { r: 255, g: 0, b: 0, a: 1 } });
    const reordered = editor.reorderAnnotation('first', 1);
    expect(editor.reorderAnnotation('first', 1)).toBe(reordered);
    editor.removeAnnotation('second');
    expect(frames.pending.size).toBe(1);
    frames.flush();
    expect(pixels(target)).toEqual([blue, blue]);
    editor.undo();
    const beforeReorder = editor.undo();
    expect(beforeReorder.document.annotations.map((annotation) => annotation.id)).toEqual(['first', 'second']);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([red, blue]);
    const redone = editor.redo();
    expect(redone.document).toBe(reordered.document);
    frames.flush();
    expect(pixels(target)).toEqual([blue, blue]);
    expect(observed).toHaveLength(8);
  });

  it('rejects invalid annotation commands without changing state, redo, notifications, or a valid frame', async () => {
    const frames = animationFrames();
    const first = box('first');
    const { editor } = await fixture({}, [first]);
    const target = canvas();
    editor.setPreview(target);
    editor.addAnnotation(box('second'));
    editor.undo();
    frames.flush();
    const before = editor.state;
    const frame = pixels(target);
    const listener = vi.fn();
    editor.subscribe(listener);
    expect(() => editor.addAnnotation(first)).toThrow(RangeError);
    expect(() => editor.updateAnnotation(box('missing'))).toThrow(RangeError);
    expect(() => editor.updateAnnotation({ ...first, opacity: 2 })).toThrow(RangeError);
    expect(() => editor.removeAnnotation('missing')).toThrow(RangeError);
    expect(() => editor.reorderAnnotation('first', 1)).toThrow(RangeError);
    expect(editor.state).toBe(before);
    expect(editor.state.canRedo).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    expect(frames.pending.size).toBe(0);
    expect(pixels(target)).toEqual(frame);
    expect(editor.redo().document.annotations.map((annotation) => annotation.id)).toEqual(['first', 'second']);
  });

  it('preserves annotation data and restores remapped geometry through undo and redo notifications', async () => {
    const annotation: RectangleAnnotation = {
      type: 'rectangle', id: 'box', rect: { x: 0, y: 0, width: 0.5, height: 1 },
      transform: translationMatrix(0.25, 0), opacity: 1,
      fill: { r: 255, g: 0, b: 0, a: 1 }, stroke: null,
    };
    const { editor } = await fixture({}, [annotation]);
    const initial = editor.state;
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const flipped = editor.updateGeometry({ flipX: true });
    expect(flipped.document.annotations[0]).toEqual({
      ...annotation, transform: { a: -1, b: 0, c: 0, d: 1, e: 1.75, f: 0 },
    });
    const undone = editor.undo();
    expect(undone.document).toBe(initial.document);
    expect(undone.document.annotations).toEqual([annotation]);
    const redone = editor.redo();
    expect(redone.document).toBe(flipped.document);
    expect(observed).toEqual([flipped, undone, redone]);
  });

  it('publishes immutable document/history snapshots and preserves redo on no-op edits', async () => {
    const { editor } = await fixture();
    const initial = editor.state;
    const observed: EditorState[] = [];
    const unsubscribe = editor.subscribe((state) => observed.push(state));
    expect(editor.undo()).toBe(initial);
    const flipped = editor.updateGeometry({ flipX: true });
    expect(flipped.canUndo).toBe(true);
    expect(Object.isFrozen(flipped)).toBe(true);
    expect(initial.document.geometry.flipX).toBe(false);
    expect(editor.updateGeometry({ flipX: true })).toBe(flipped);
    const restored = editor.undo();
    expect(restored.document).toBe(initial.document);
    expect(restored.canRedo).toBe(true);
    expect(editor.updateGeometry({})).toBe(restored);
    const redone = editor.redo();
    expect(redone.document).toBe(flipped.document);
    expect(redone.canRedo).toBe(false);
    unsubscribe();
    unsubscribe();
    editor.updateGeometry({ flipY: true });
    expect(observed).toEqual([flipped, restored, redone]);
  });

  it('keeps history, notifications, and preview intact when an edit cannot be rendered', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const target = canvas();
    editor.setPreview(target);
    editor.updateGeometry({ flipX: true });
    editor.undo();
    frames.flush();
    const before = editor.state;
    const listener = vi.fn();
    editor.subscribe(listener);
    expect(() => editor.updateGeometry({ crop: { x: 0, y: 0, width: 0, height: 1 } })).toThrow(RangeError);
    expect(() => editor.updateGeometry({
      crop: { x: 0, y: 0, width: Number.MIN_VALUE, height: 1 },
      outputSize: { width: 2, height: 1 },
    })).toThrow(RangeError);
    expect(editor.state).toBe(before);
    expect(editor.state.canRedo).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    expect(frames.pending.size).toBe(0);
    expect(pixels(target)).toEqual([red, blue]);
  });

  it('coalesces edits and undo into one preview of the latest document', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const target = new OffscreenCanvas(2, 1);
    editor.setPreview(target, { imageSmoothingEnabled: false });
    editor.updateGeometry({ flipX: true });
    editor.updateGeometry({ outputSize: { width: 4, height: 1 } });
    editor.undo();
    expect(frames.pending.size).toBe(1);
    expect(pixels(target)).toEqual([clear, clear]);
    frames.flush();
    expect(pixels(target)).toEqual([blue, red]);
    expect(frames.pending.size).toBe(0);
    editor.updateGeometry({ flipX: false });
    frames.flush();
    expect(pixels(target)).toEqual([red, blue]);
  });

  it('exports the snapshot at invocation without waiting for preview or later edits', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const target = canvas();
    editor.setPreview(target);
    editor.updateGeometry({ crop: { x: 1, y: 0, width: 1, height: 1 } });
    const exported = editor.exportPng();
    editor.updateGeometry({ crop: { x: 0, y: 0, width: 2, height: 1 } });
    const decoded = await decode(await exported);
    expect(decoded.width).toBe(1);
    expect(pixels(decoded)).toEqual([blue]);
    expect(pixels(target)).toEqual([clear, clear]);
    expect(frames.pending.size).toBe(1);
    frames.flush();
    expect(pixels(target)).toEqual([red, blue]);
  });

  it('copies viewport options, replaces pending targets, and detaches without editing history', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const original = editor.state;
    const oldTarget = canvas();
    const target = canvas(3);
    const matrix = { ...translationMatrix(1, 0) };
    const options = { outputToCanvas: matrix, imageSmoothingEnabled: false };
    editor.setPreview(oldTarget);
    editor.setPreview(target, options);
    matrix.e = 20;
    options.outputToCanvas = { ...translationMatrix(30, 0) };
    expect(frames.pending.size).toBe(1);
    frames.flush();
    expect(pixels(target)).toEqual([clear, red, blue]);
    expect(pixels(oldTarget)).toEqual([clear, clear]);
    expect(editor.state).toBe(original);
    editor.setPreview(oldTarget);
    editor.setPreview(null);
    frames.flush();
    expect(frames.pending.size).toBe(0);
    expect(frames.cancelled).toEqual([1]);
    expect(pixels(oldTarget)).toEqual([clear, clear]);
  });

  it('reports preview failures without rolling back edits and can render again', async () => {
    const frames = animationFrames();
    const errors: unknown[] = [];
    const { editor } = await fixture({ onError: (error) => errors.push(error) });
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    editor.setPreview(target, { outputToCanvas: translationMatrix(NaN, 0) });
    const edited = editor.updateGeometry({ flipX: true });
    frames.flush();
    expect(editor.state).toBe(edited);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(RangeError);
    expect(pixels(target)).toEqual([red, blue]);
    editor.setPreview(target);
    frames.flush();
    expect(pixels(target)).toEqual([blue, red]);
  });

  it('copies getter-backed preview settings and native DOMMatrix coefficients before a deferred draw', async () => {
    const frames = animationFrames();
    const errors: unknown[] = [];
    const { editor } = await fixture({ onError: (error) => errors.push(error) });
    const target = canvas(5);
    const matrix = new DOMMatrix().translate(1, 0).scale(2, 1);
    const options = new class {
      get outputToCanvas(): DOMMatrix { return matrix; }
      get imageSmoothingEnabled(): boolean { return false; }
    }();
    editor.setPreview(target, options);
    matrix.e = 20;
    frames.flush();
    expect(errors).toEqual([]);
    expect(pixels(target)).toEqual([clear, red, red, blue, blue]);
  });

  it('delivers nested edits in order and isolates subscriber exceptions', async () => {
    const errors: unknown[] = [];
    const { editor } = await fixture({ onError: (error) => errors.push(error) });
    const observed: number[] = [];
    const failure = new Error('subscriber failed');
    editor.subscribe((state) => {
      if (state.document.geometry.rotation === 0) editor.updateGeometry({ rotation: Math.PI / 2 });
    });
    editor.subscribe(() => { throw failure; });
    editor.subscribe((state) => observed.push(state.document.geometry.rotation));
    const first = editor.updateGeometry({ flipX: true });
    expect(first.document.geometry.rotation).toBe(0);
    expect(editor.state.document.geometry.rotation).toBe(Math.PI / 2);
    expect(observed).toEqual([0, Math.PI / 2]);
    expect(errors).toEqual([failure, failure]);
  });

  it('cancels frame id zero and remaining notifications when disposed by a subscriber', async () => {
    const frames = animationFrames();
    const { editor, bitmap } = await fixture();
    const target = canvas();
    const remaining = vi.fn();
    editor.setPreview(target);
    const exporting = editor.exportPng();
    editor.subscribe(() => editor.dispose());
    const unsubscribe = editor.subscribe(remaining);
    editor.updateGeometry({ flipX: true });
    editor.dispose();
    unsubscribe();
    frames.flush();
    expect(frames.cancelled).toEqual([0]);
    expect(remaining).not.toHaveBeenCalled();
    expect(pixels(target)).toEqual([clear, clear]);
    expect(bitmap.width).toBe(2);
    expect(pixels(await decode(await exporting))).toEqual([red, blue]);
    expect(editor.state.document.geometry.flipX).toBe(true);
    expect(() => editor.updateGeometry({ flipX: false })).toThrow('disposed');
    expect(() => editor.undo()).toThrow('disposed');
    expect(() => editor.redo()).toThrow('disposed');
    expect(() => editor.addAnnotation(box('box'))).toThrow('disposed');
    expect(() => editor.updateAnnotation(box('box'))).toThrow('disposed');
    expect(() => editor.removeAnnotation('box')).toThrow('disposed');
    expect(() => editor.reorderAnnotation('box', 0)).toThrow('disposed');
    expect(() => editor.setPreview(null)).toThrow('disposed');
    expect(() => editor.subscribe(remaining)).toThrow('disposed');
    await expect(editor.exportPng()).rejects.toThrow('disposed');
  });

  it('validates initial bitmap dimensions and supports editing/export without a preview scheduler', async () => {
    const { editor, bitmap } = await fixture({ maxUndoSteps: 1 });
    expect(() => createEditorController(
      createImageDocument({ id: 'original', width: 3, height: 1 }), bitmap,
    )).toThrow(RangeError);
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    editor.updateGeometry({ flipX: true });
    editor.updateGeometry({ flipY: true });
    const previous = editor.undo();
    expect(previous.document.geometry.flipX).toBe(true);
    expect(previous.document.geometry.flipY).toBe(false);
    expect(previous.canUndo).toBe(false);
    expect(editor.undo()).toBe(previous);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([blue, red]);
    expect(() => editor.setPreview(canvas())).toThrow('animation frame');
  });
});
