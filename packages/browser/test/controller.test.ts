import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImageDocument, translationMatrix } from '@onwrite/quadro-core';
import type { Annotation, RectangleAnnotation } from '@onwrite/quadro-core';
import { createEditorController } from '../src/index.js';
import type { CanvasTarget, EditorControllerOptions, EditorState } from '../src/index.js';

const red = [255, 0, 0, 255];
const blue = [0, 0, 255, 255];
const green = [0, 255, 0, 255];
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
  it('derives live background values from where the gesture began, so rounding never accumulates', async () => {
    const { editor } = await fixture();
    editor.updateGeometry({ outputSize: { width: 801, height: 333 } });
    const before = editor.state.document;
    const background = { name: 'mint' as const, cornerRadius: 0, shadow: 0 };
    editor.beginTransaction();
    for (let step = 0; step <= 50; step++) editor.updateBackground({ ...background, padding: step / 100 });
    editor.updateBackground(null);
    expect(editor.state.document).toEqual(before);
    editor.updateBackground({ ...background, padding: 0.5 });
    editor.commitTransaction();
    // Half the 1px side rounds to 1px all round: 2 × 1 becomes 4 × 3 at the same scale.
    expect(editor.state.document.geometry.outputSize).toEqual({ width: 1602, height: 999 });
    expect(editor.undo().document).toEqual(before);
  });

  it('reverts every document edit atomically and restores original pixels without losing undo', async () => {
    const frames = animationFrames();
    const { editor, bitmap } = await fixture();
    const original = editor.state.document;
    editor.addAnnotation(box('box'));
    editor.selectAnnotation('box');
    editor.updateGeometry({
      crop: { x: 1, y: 0, width: 1, height: 1 },
      rotation: Math.PI / 2, flipX: true, flipY: true,
      outputSize: { width: 3, height: 4 },
    });
    editor.updateAdjustments({ brightness: 0.5, contrast: 1.5, saturation: 0.25, exposure: 1 });
    editor.updateFilter({ name: 'film', strength: 0.5 });
    const edited = editor.state.document;
    const observed: EditorState[] = [];
    editor.subscribe(state => observed.push(state));
    const target = canvas();
    editor.setPreview(target);
    const reverted = editor.revert();
    expect(observed).toEqual([reverted]);
    expect(reverted.document).toEqual(original);
    expect(reverted.selectedAnnotationId).toBeNull();
    frames.flush();
    expect(pixels(target)).toEqual([red, blue]);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([red, blue]);
    expect([bitmap.width, bitmap.height]).toEqual([2, 1]);
    expect(editor.undo().document).toBe(edited);
    expect(editor.redo().document).toEqual(original);
  });

  it('preserves redo for an unchanged revert and lets a transaction cancel or commit the reset', async () => {
    const { editor } = await fixture();
    editor.updateGeometry({ flipX: true });
    const edited = editor.state.document;
    const original = editor.undo();
    expect(editor.revert()).toBe(original);
    expect(editor.state.canRedo).toBe(true);
    editor.redo();
    editor.beginTransaction();
    editor.revert();
    expect(editor.state.document).toEqual(original.document);
    expect(editor.state.isTransactionActive).toBe(true);
    expect(editor.cancelTransaction().document).toBe(edited);
    editor.beginTransaction();
    editor.revert();
    editor.commitTransaction();
    expect(editor.undo().document).toBe(edited);
    editor.dispose();
    expect(editor.revert).toThrow('disposed');
  });

  it('coalesces adjustment drafts, captures export pixels, and commits or cancels one history step', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    const original = editor.state.document;
    editor.updateGeometry({ flipX: true });
    editor.undo();
    editor.beginTransaction();
    editor.updateAdjustments({ brightness: 0.5 });
    const exporting = editor.exportPng();
    editor.updateAdjustments({ brightness: 0.25 });
    expect(frames.pending.size).toBe(1);
    frames.flush();
    await expect.poll(() => pixels(target)).toEqual([[189, 0, 0, 255], [0, 0, 181, 255]]);
    editor.cancelTransaction();
    expect(editor.state.document).toBe(original);
    expect(editor.state.canRedo).toBe(true);
    expect(pixels(await decode(await exporting))).toEqual([[210, 0, 0, 255], [0, 0, 205, 255]]);
    frames.flush();
    expect(pixels(target)).toEqual([red, blue]);
    editor.beginTransaction();
    editor.updateAdjustments({ brightness: 0.5 });
    editor.updateAdjustments({ brightness: 0.75 });
    const applied = editor.commitTransaction();
    expect(applied.canRedo).toBe(false);
    expect(editor.undo().document).toBe(original);
    expect(editor.state.canUndo).toBe(false);
    expect(editor.redo().document.adjustments.brightness).toBe(0.75);
    const state = editor.state;
    expect(() => editor.updateAdjustments({ brightness: NaN })).toThrow(RangeError);
    expect(editor.state).toBe(state);
    editor.dispose();
    expect(() => editor.updateAdjustments({ brightness: 1 })).toThrow('disposed');
  });

  it('filters image pixels but not annotations, coalesces strength drafts, and draws thumbnails without editing', async () => {
    const frames = animationFrames();
    const { editor } = await fixture({}, [box('box')]);
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    const original = editor.state.document;
    const isGray = ([r, g, b]: number[]) => g === r && b === r;
    const mono = editor.updateFilter({ name: 'mono', strength: 1 }).document;
    expect(mono.filter).toEqual({ name: 'mono', strength: 1 });
    frames.flush();
    await expect.poll(() => isGray(pixels(target)[1]!) && pixels(target)[1]![0] !== 0).toBe(true);
    expect(pixels(target)[0]).toEqual(green);
    const exported = pixels(await decode(await editor.exportPng()));
    expect(exported).toEqual(pixels(target));
    editor.beginTransaction();
    editor.updateFilter({ name: 'mono', strength: 0.5 });
    editor.updateFilter({ name: 'mono', strength: 0.25 });
    expect(editor.commitTransaction().document.filter).toEqual({ name: 'mono', strength: 0.25 });
    expect(editor.undo().document).toBe(mono);
    expect(editor.undo().document).toBe(original);
    expect(editor.redo().document).toBe(mono);

    const state = editor.state;
    const thumbnail = canvas(4, 4);
    editor.renderFilterThumbnail(thumbnail, null);
    // The 2×1 image covers the square, centred, without the annotation.
    for (const row of [0, 3]) {
      const [left, right] = [pixels(thumbnail)[row * 4]!, pixels(thumbnail)[row * 4 + 3]!];
      expect(left[0]).toBeGreaterThan(left[2]!);
      expect(right[2]).toBeGreaterThan(right[0]!);
      expect([left[1], right[1], left[3], right[3]]).toEqual([0, 0, 255, 255]);
    }
    editor.renderFilterThumbnail(thumbnail, { name: 'noir', strength: 1 });
    expect(pixels(thumbnail).every(isGray)).toBe(true);
    expect(editor.state).toBe(state);
    expect(() => editor.updateFilter({ name: 'sepia', strength: 1 } as never)).toThrow(TypeError);
    expect(() => editor.updateFilter({ name: 'film', strength: 2 })).toThrow(RangeError);
    expect(editor.state).toBe(state);
    editor.dispose();
    expect(() => editor.updateFilter(null)).toThrow('disposed');
    expect(() => editor.renderFilterThumbnail(thumbnail, null)).toThrow('disposed');
  });

  it('previews the whole image uncropped with annotations anchored, while export keeps the crop', async () => {
    const frames = animationFrames();
    const { editor } = await fixture({}, [box('box')]);
    // The box covers the red source pixel; cropping to the blue pixel moves it out of the output.
    editor.updateGeometry({ crop: { x: 1, y: 0, width: 1, height: 1 } });
    const target = canvas();
    editor.setPreview(target, { uncropped: true });
    frames.flush();
    await expect.poll(() => pixels(target)).toEqual([green, blue]);
    editor.setPreview(target);
    frames.flush();
    await expect.poll(() => pixels(target)).toEqual([blue, clear]);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([blue]);
    expect(editor.state.document.geometry.crop).toEqual({ x: 1, y: 0, width: 1, height: 1 });
    expect(() => editor.setPreview(target, { uncropped: 'yes' } as never)).toThrow(TypeError);
  });

  it('previews and exports live geometry/annotation drafts while committing one undo step', async () => {
    const frames = animationFrames();
    const annotation = box('box');
    const { editor } = await fixture({}, [annotation]);
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    const original = editor.state;
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const begun = editor.beginTransaction();
    expect(begun.document).toBe(original.document);
    expect(begun.isTransactionActive).toBe(true);
    expect(frames.pending.size).toBe(0);
    const first = editor.updateAnnotation({ ...annotation, transform: translationMatrix(0.25, 0) });
    const second = editor.updateAnnotation({ ...annotation, transform: translationMatrix(1, 0) });
    const draft = editor.updateGeometry({ flipX: true });
    expect(draft.canUndo).toBe(false);
    expect(draft.canRedo).toBe(false);
    expect(frames.pending.size).toBe(1);
    expect(pixels(target)).toEqual([green, blue]);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([green, red]);
    frames.flush();
    expect(pixels(target)).toEqual([green, red]);
    const committed = editor.commitTransaction();
    expect(committed.document).toBe(draft.document);
    expect(committed.isTransactionActive).toBe(false);
    expect(committed.canUndo).toBe(true);
    expect(frames.pending.size).toBe(0);
    expect(observed).toEqual([begun, first, second, draft, committed]);
    expect(editor.undo().document).toBe(original.document);
    expect(editor.state.canUndo).toBe(false);
    frames.flush();
    expect(pixels(target)).toEqual([green, blue]);
    expect(editor.redo().document).toBe(committed.document);
    frames.flush();
    expect(pixels(target)).toEqual([green, red]);
  });

  it('cancels a visible draft, preserves redo, and keeps in-flight exports bound to their invocation', async () => {
    const frames = animationFrames();
    const annotation = box('box');
    const { editor } = await fixture({}, [annotation]);
    editor.updateGeometry({ flipX: true });
    const start = editor.undo();
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    editor.beginTransaction();
    editor.updateAnnotation({ ...annotation, transform: translationMatrix(1, 0) });
    frames.flush();
    expect(pixels(target)).toEqual([red, green]);
    const exporting = editor.exportPng();
    const canceled = editor.cancelTransaction();
    expect(canceled.document).toBe(start.document);
    expect(canceled.isTransactionActive).toBe(false);
    expect(canceled.canRedo).toBe(true);
    expect(frames.pending.size).toBe(1);
    expect(pixels(await decode(await exporting))).toEqual([red, green]);
    frames.flush();
    expect(pixels(target)).toEqual([green, blue]);
    expect(pixels(await decode(await editor.exportPng()))).toEqual([green, blue]);
    editor.redo();
    frames.flush();
    expect(pixels(target)).toEqual([blue, green]);
  });

  it('publishes transaction flag changes without redundant previews and preserves redo for no-op groups', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    editor.updateGeometry({ flipX: true });
    const start = editor.undo();
    editor.setPreview(canvas());
    frames.flush();
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    editor.beginTransaction();
    expect(editor.state.canRedo).toBe(false);
    const empty = editor.commitTransaction();
    expect(empty.document).toBe(start.document);
    expect(empty.canRedo).toBe(true);
    expect(frames.pending.size).toBe(0);
    const begun = editor.beginTransaction();
    expect(editor.updateGeometry({})).toBe(begun);
    editor.updateGeometry({ flipY: true });
    editor.updateGeometry({ flipY: false });
    const unchanged = editor.commitTransaction();
    expect(unchanged.document).toBe(start.document);
    expect(unchanged.canUndo).toBe(false);
    expect(unchanged.canRedo).toBe(true);
    expect(observed.map((state) => state.isTransactionActive)).toEqual([true, false, true, true, true, false]);
    expect(editor.redo().document.geometry.flipX).toBe(true);
  });

  it('rejects transaction misuse and invalid drafts without changing state or scheduled work', async () => {
    const frames = animationFrames();
    const { editor } = await fixture();
    editor.updateGeometry({ flipX: true });
    const start = editor.undo();
    editor.setPreview(canvas());
    frames.flush();
    expect(() => editor.commitTransaction()).toThrow('No history transaction');
    expect(() => editor.cancelTransaction()).toThrow('No history transaction');
    expect(editor.state).toBe(start);
    editor.beginTransaction();
    const draft = editor.updateGeometry({ flipY: true });
    frames.flush();
    const listener = vi.fn();
    editor.subscribe(listener);
    for (const command of [
      editor.beginTransaction, editor.undo, editor.redo,
      () => editor.updateGeometry({ crop: { x: 0, y: 0, width: 0, height: 1 } }),
      () => editor.addAnnotation({ ...box('box'), opacity: 2 }),
    ]) {
      expect(command).toThrow();
      expect(editor.state).toBe(draft);
      expect(editor.state.isTransactionActive).toBe(true);
    }
    expect(listener).not.toHaveBeenCalled();
    expect(frames.pending.size).toBe(0);
    expect(editor.cancelTransaction().document).toBe(start.document);
    expect(editor.state.canRedo).toBe(true);
  });

  it('delivers a subscriber-triggered transaction commit after its draft notification', async () => {
    const { editor } = await fixture();
    const original = editor.state;
    editor.beginTransaction();
    editor.subscribe((state) => {
      if (state.isTransactionActive && state.document.geometry.flipX) editor.commitTransaction();
    });
    const observed: EditorState[] = [];
    editor.subscribe((state) => observed.push(state));
    const draft = editor.updateGeometry({ flipX: true });
    const committed = editor.state;
    expect(draft.isTransactionActive).toBe(true);
    expect(committed.isTransactionActive).toBe(false);
    expect(committed.document).toBe(draft.document);
    expect(committed.canUndo).toBe(true);
    expect(observed).toEqual([draft, committed]);
    expect(editor.undo().document).toBe(original.document);
  });

  it('silently cancels an unfinished transaction on disposal while an already-started export can finish', async () => {
    const frames = animationFrames();
    const annotation = box('box');
    const { editor, bitmap } = await fixture({}, [annotation]);
    editor.updateGeometry({ flipX: true });
    const start = editor.undo();
    const target = canvas();
    editor.setPreview(target);
    frames.flush();
    editor.beginTransaction();
    editor.updateAnnotation({ ...annotation, transform: translationMatrix(1, 0) });
    const exporting = editor.exportPng();
    const listener = vi.fn();
    editor.subscribe(listener);
    editor.dispose();
    editor.dispose();
    expect(editor.state.document).toBe(start.document);
    expect(editor.state.isTransactionActive).toBe(false);
    expect(editor.state.canRedo).toBe(true);
    expect(frames.pending.size).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    expect(bitmap.width).toBe(2);
    expect(pixels(target)).toEqual([green, blue]);
    expect(pixels(await decode(await exporting))).toEqual([red, green]);
  });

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
    expect(() => editor.beginTransaction()).toThrow('disposed');
    expect(() => editor.commitTransaction()).toThrow('disposed');
    expect(() => editor.cancelTransaction()).toThrow('disposed');
    expect(() => editor.addAnnotation(box('box'))).toThrow('disposed');
    expect(() => editor.updateAnnotation(box('box'))).toThrow('disposed');
    expect(() => editor.removeAnnotation('box')).toThrow('disposed');
    expect(() => editor.reorderAnnotation('box', 0)).toThrow('disposed');
    expect(() => editor.selectAnnotation(null)).toThrow('disposed');
    expect(() => editor.beginAnnotationDrag({ x: 0, y: 0 })).toThrow('disposed');
    expect(() => editor.updateAnnotationDrag({ x: 0, y: 0 })).toThrow('disposed');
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
