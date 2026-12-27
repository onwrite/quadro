import { describe, expect, it } from 'vitest';
import {
  addAnnotation,
  createImageDocument,
  createImageHistory,
  identityMatrix,
  planImageTransform,
  updateImageGeometry,
  updateImageAdjustments,
  updateImageBackground,
  updateImageFilter,
} from '../src/index.js';
import type { ImageDocument, ImageGeometry } from '../src/index.js';

function initialDocument(): ImageDocument {
  return createImageDocument({ id: 'original', width: 400, height: 300 });
}

describe('image history', () => {
  it.each(['brightness', 'contrast', 'saturation', 'exposure'] as const)('records %s and preserves redo through canceled or unchanged adjustment transactions', key => {
    const history = createImageHistory(initialDocument());
    const original = history.document;
    const adjusted = history.commit(updateImageAdjustments(original, { [key]: 0.5 }));
    expect(history.undo()).toBe(original);
    expect(history.redo()).toBe(adjusted);
    history.undo();
    history.beginTransaction();
    history.commit(updateImageAdjustments(history.document, { [key]: 1.5 }));
    expect(history.cancelTransaction()).toBe(original);
    expect(history.canRedo).toBe(true);
    history.beginTransaction();
    history.commit(updateImageAdjustments(history.document, { [key]: 0.25 }));
    history.commit(updateImageAdjustments(history.document, { [key]: original.adjustments[key] }));
    expect(history.commitTransaction()).toBe(original);
    expect(history.redo()).toBe(adjusted);
  });

  it('records filter looks and strengths and treats a transaction that restores the look as unchanged', () => {
    const history = createImageHistory(initialDocument());
    const original = history.document;
    const film = history.commit(updateImageFilter(original, { name: 'film', strength: 1 }));
    const faded = history.commit(updateImageFilter(film, { name: 'film', strength: 0.5 }));
    expect(history.undo()).toBe(film);
    expect(history.undo()).toBe(original);
    expect(history.redo()).toBe(film);
    history.beginTransaction();
    history.commit(updateImageFilter(history.document, { name: 'film', strength: 0.25 }));
    history.commit(updateImageFilter(history.document, { name: 'mono', strength: 1 }));
    history.commit(updateImageFilter(history.document, { name: 'film', strength: 1 }));
    expect(history.commitTransaction()).toBe(film);
    expect(history.redo()).toBe(faded);
    expect(history.commit(updateImageFilter(faded, null))).not.toBe(faded);
    expect(history.undo()).toBe(faded);
  });

  it('records each background setting as an edit and ignores identical backgrounds', () => {
    const original = createImageDocument({ id: 'original', width: 400, height: 300 });
    const history = createImageHistory(original);
    const background = { name: 'cobalt' as const, padding: 0.1, cornerRadius: 0.02, shadow: 0.5 };
    history.commit(updateImageBackground(original, background));
    for (const patch of [{ name: 'mint' as const }, { padding: 0.2 }, { cornerRadius: 0.1 }, { shadow: 1 }]) {
      const current = history.document;
      const next = updateImageBackground(current, { ...current.background!, ...patch });
      expect(history.commit(next)).not.toBe(current);
      expect(history.commit(next)).toBe(history.document);
      expect(history.undo()).toBe(current);
      history.redo();
    }
  });

  it('walks backwards and forwards through complete edit snapshots in order', () => {
    const original = initialDocument();
    const history = createImageHistory(original);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    const cropped = history.commit(updateImageGeometry(history.document, {
      crop: { x: 10, y: 20, width: 120, height: 80 },
    }));
    const rotated = history.commit(updateImageGeometry(history.document, { rotation: Math.PI / 2 }));
    expect(planImageTransform(history.document).outputSize).toEqual({ width: 80, height: 120 });

    expect(history.undo()).toBe(cropped);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(true);
    expect(history.undo()).toEqual(original);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    const earliest = history.document;
    expect(history.undo()).toBe(earliest);
    expect(history.redo()).toBe(cropped);
    expect(history.redo()).toBe(rotated);
    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBe(rotated);
    expect(history.document).toBe(rotated);
    expect(original.geometry.rotation).toBe(0);
  });

  it('discards the redo branch when a new edit is committed after undo', () => {
    const history = createImageHistory(initialDocument());
    const first = history.commit(updateImageGeometry(history.document, { rotation: 0.5 }));
    history.commit(updateImageGeometry(history.document, { flipX: true }));
    history.undo();
    const branch = history.commit(updateImageGeometry(history.document, { flipY: true }));

    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBe(branch);
    expect(history.undo()).toBe(first);
    expect(history.redo()).toBe(branch);
    expect(history.document.geometry.flipX).toBe(false);
  });

  it('ignores identical values without adding an undo step or losing redo', () => {
    const history = createImageHistory(initialDocument());
    const baseline = history.document;
    expect(history.commit(updateImageGeometry(baseline, {}))).toBe(baseline);
    expect(history.canUndo).toBe(false);
    const resized = history.commit(updateImageGeometry(history.document, { outputSize: { width: 80, height: 60 } }));
    const identical = JSON.parse(JSON.stringify(resized)) as ImageDocument;
    expect(history.commit(identical)).toBe(resized);
    history.undo();
    expect(history.commit(updateImageGeometry(history.document, {}))).toBe(baseline);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe(resized);
  });

  it('records changes to each persistent geometry field, including output size removal', () => {
    const history = createImageHistory(initialDocument());
    const edits: Partial<ImageGeometry>[] = [
      { crop: { x: 10, y: 20, width: 120, height: 80 } },
      { rotation: 0.5 },
      { flipX: true },
      { flipY: true },
      { outputSize: { width: 160, height: 90 } },
      { outputSize: { width: 180, height: 90 } },
      { outputSize: { width: 180, height: 100 } },
      { outputSize: null },
    ];
    const snapshots = [history.document];
    for (const edit of edits) {
      snapshots.push(history.commit(updateImageGeometry(history.document, edit)));
    }
    for (const snapshot of snapshots.slice(0, -1).reverse()) {
      expect(history.undo()).toBe(snapshot);
    }
    expect(history.canUndo).toBe(false);
  });

  it('evicts the oldest undo snapshots and keeps the retained chain usable through redo', () => {
    const history = createImageHistory(initialDocument(), 2);
    const first = history.commit(updateImageGeometry(history.document, { rotation: 0.1 }));
    const second = history.commit(updateImageGeometry(history.document, { rotation: 0.2 }));
    const third = history.commit(updateImageGeometry(history.document, { rotation: 0.3 }));

    expect(history.undo()).toBe(second);
    expect(history.undo()).toBe(first);
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toBe(first);
    expect(history.redo()).toBe(second);
    expect(history.redo()).toBe(third);
    const fourth = history.commit(updateImageGeometry(history.document, { rotation: 0.4 }));
    expect(history.undo()).toBe(third);
    expect(history.undo()).toBe(second);
    expect(history.canUndo).toBe(false);
    expect(history.redo()).toBe(third);
    expect(history.redo()).toBe(fourth);
  });

  it('supports zero retention while continuing to accept edits', () => {
    const history = createImageHistory(initialDocument(), 0);
    const edited = history.commit(updateImageGeometry(history.document, { flipX: true }));
    expect(history.document).toBe(edited);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe(edited);
    expect(history.redo()).toBe(edited);
  });

  it('validates documents before changing current, undo, or redo state', () => {
    const history = createImageHistory(initialDocument());
    const edited = history.commit(updateImageGeometry(history.document, { rotation: 0.5 }));
    const baseline = history.undo();
    const invalid = JSON.parse(JSON.stringify(baseline)) as ImageDocument;
    Reflect.deleteProperty(invalid.geometry, 'crop');

    expect(() => history.commit(invalid)).toThrow(TypeError);
    expect(() => history.reset(invalid)).toThrow(TypeError);
    expect(history.document).toBe(baseline);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe(edited);
    expect(history.undo()).toBe(baseline);
    expect(() => createImageHistory(invalid)).toThrow(TypeError);
  });

  it('rejects source replacements on commit and preserves redo until an explicit reset', () => {
    const history = createImageHistory(initialDocument());
    const edited = history.commit(updateImageGeometry(history.document, { flipX: true }));
    const baseline = history.undo();
    for (const source of [
      { id: 'another', width: 400, height: 300 },
      { id: 'original', width: 500, height: 300 },
      { id: 'original', width: 400, height: 500 },
    ]) {
      expect(() => history.commit(createImageDocument(source))).toThrow(RangeError);
      expect(history.document).toBe(baseline);
      expect(history.canRedo).toBe(true);
    }
    expect(history.redo()).toBe(edited);
    history.undo();
    const replacement = createImageDocument({ id: 'another', width: 200, height: 150 });
    expect(history.reset(replacement)).toEqual(replacement);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    history.commit(updateImageGeometry(history.document, { flipY: true }));
    expect(history.undo()).toEqual(replacement);
  });

  it('clears undo and redo while retaining current edits when reset has no argument', () => {
    const history = createImageHistory(initialDocument());
    const current = history.commit(updateImageGeometry(history.document, { rotation: 0.5 }));
    history.commit(updateImageGeometry(history.document, { flipX: true }));
    history.undo();
    const reset = history.reset();
    expect(reset).toEqual(current);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe(reset);
    expect(history.redo()).toBe(reset);
  });

  it('isolates retained snapshots from mutations of caller-owned restored documents', () => {
    const input = JSON.parse(JSON.stringify(initialDocument())) as ImageDocument;
    const history = createImageHistory(input);
    Reflect.set(input.source, 'width', 900);
    Reflect.set(input.geometry.crop, 'width', 900);
    expect(history.document.source.width).toBe(400);
    const editedInput = JSON.parse(JSON.stringify(updateImageGeometry(history.document, {
      crop: { x: 10, y: 20, width: 120, height: 80 },
      outputSize: { width: 160, height: 90 },
    }))) as ImageDocument;
    const retained = history.commit(editedInput);
    Reflect.set(editedInput.geometry.crop, 'x', 100);
    Reflect.set(editedInput.geometry.outputSize!, 'width', 999);
    history.undo();
    expect(history.document.geometry.crop.width).toBe(400);
    history.redo();
    expect(history.document).toBe(retained);
    expect(history.document.geometry.crop.x).toBe(10);
    expect(history.document.geometry.outputSize?.width).toBe(160);
    expect(Reflect.set(history.document.geometry.crop, 'x', 100)).toBe(false);
  });

  it.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects an invalid retention limit: %s', (limit) => {
    expect(() => createImageHistory(initialDocument(), limit)).toThrow(RangeError);
  });
});

describe('history transactions', () => {
  it('keeps drafts live and groups geometry and scene edits into one complete undo/redo step', () => {
    const history = createImageHistory(initialDocument());
    const original = history.document;
    const start = history.commit(updateImageGeometry(original, { flipY: true }));
    history.commit(updateImageGeometry(start, { flipX: true }));
    expect(history.undo()).toBe(start);
    expect(history.canRedo).toBe(true);
    expect(history.beginTransaction()).toBe(start);
    expect(history.isTransactionActive).toBe(true);
    expect(history.canUndo).toBe(false);
    const cropped = history.commit(updateImageGeometry(history.document, {
      crop: { x: 10, y: 20, width: 120, height: 80 },
    }));
    expect(history.document).toBe(cropped);
    history.commit(addAnnotation(history.document, {
      type: 'rectangle', id: 'box', rect: { x: 0, y: 0, width: 10, height: 20 },
      transform: identityMatrix(), opacity: 1,
      fill: { r: 255, g: 0, b: 0, a: 1 }, stroke: null,
    }));
    const final = history.commit(updateImageGeometry(history.document, { rotation: Math.PI / 2 }));
    expect(history.commitTransaction()).toBe(final);
    expect(history.isTransactionActive).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe(start);
    expect(history.document.annotations).toEqual([]);
    expect(history.undo()).toBe(original);
    expect(history.canUndo).toBe(false);
    expect(history.redo()).toBe(start);
    expect(history.redo()).toBe(final);
    expect(history.document.annotations).toHaveLength(1);
    expect(planImageTransform(history.document).outputSize).toEqual({ width: 80, height: 120 });
  });

  it('cancels drafts by restoring the exact starting snapshot and both pre-existing stacks', () => {
    const history = createImageHistory(initialDocument());
    const original = history.document;
    const start = history.commit(updateImageGeometry(original, { flipX: true }));
    const next = history.commit(updateImageGeometry(start, { flipY: true }));
    history.undo();
    history.beginTransaction();
    history.commit(updateImageGeometry(history.document, { rotation: 0.2 }));
    history.commit(updateImageGeometry(history.document, { outputSize: { width: 120, height: 80 } }));
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.cancelTransaction()).toBe(start);
    expect(history.isTransactionActive).toBe(false);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(true);
    expect(history.undo()).toBe(original);
    expect(history.redo()).toBe(start);
    expect(history.redo()).toBe(next);
  });

  it('preserves redo for empty, unchanged, and round-trip transactions', () => {
    const history = createImageHistory(initialDocument());
    const start = history.document;
    const next = history.commit(updateImageGeometry(start, { flipX: true }));
    history.undo();
    history.beginTransaction();
    expect(history.commitTransaction()).toBe(start);
    history.beginTransaction();
    expect(history.commit(JSON.parse(JSON.stringify(start)) as ImageDocument)).toBe(start);
    expect(history.commitTransaction()).toBe(start);
    history.beginTransaction();
    history.commit(updateImageGeometry(history.document, { flipY: true }));
    history.commit(updateImageGeometry(history.document, { flipY: false }));
    expect(history.document).not.toBe(start);
    expect(history.commitTransaction()).toBe(start);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe(next);
  });

  it('rejects invalid drafts without ending the transaction or losing the saved redo branch', () => {
    const history = createImageHistory(initialDocument());
    const start = history.document;
    const next = history.commit(updateImageGeometry(start, { flipX: true }));
    history.undo();
    history.beginTransaction();
    const draft = history.commit(updateImageGeometry(history.document, { flipY: true }));
    expect(() => history.commit({
      ...draft, geometry: { ...draft.geometry, crop: { x: 0, y: 0, width: 0, height: 300 } },
    })).toThrow(RangeError);
    expect(() => history.commit(createImageDocument({ id: 'other', width: 400, height: 300 }))).toThrow(RangeError);
    expect(history.document).toBe(draft);
    expect(history.isTransactionActive).toBe(true);
    expect(history.cancelTransaction()).toBe(start);
    expect(history.redo()).toBe(next);
  });

  it('rejects nesting, navigation, and reset until a transaction is resolved', () => {
    const history = createImageHistory(initialDocument());
    expect(() => history.commitTransaction()).toThrow('No history transaction');
    expect(() => history.cancelTransaction()).toThrow('No history transaction');
    const start = history.beginTransaction();
    const draft = history.commit(updateImageGeometry(start, { rotation: 0.3 }));
    for (const command of [history.beginTransaction, history.undo, history.redo, () => history.reset(initialDocument())]) {
      expect(command).toThrow('active history transaction');
      expect(history.document).toBe(draft);
      expect(history.isTransactionActive).toBe(true);
    }
    expect(history.commitTransaction()).toBe(draft);
    expect(history.undo()).toBe(start);
    expect(history.reset()).toEqual(start);
    expect(history.canRedo).toBe(false);
  });

  it.each([0, 2])('counts completed transactions rather than drafts against retention %s', (limit) => {
    const history = createImageHistory(initialDocument(), limit);
    const original = history.document;
    const first = history.commit(updateImageGeometry(original, { rotation: 0.1 }));
    const start = history.commit(updateImageGeometry(first, { rotation: 0.2 }));
    history.beginTransaction();
    for (const rotation of [0.3, 0.4, 0.5, 0.6]) history.commit(updateImageGeometry(history.document, { rotation }));
    const final = history.commitTransaction();
    if (limit === 0) {
      expect(history.canUndo).toBe(false);
      expect(history.undo()).toBe(final);
      history.beginTransaction();
      history.commit(updateImageGeometry(history.document, { flipX: true }));
      expect(history.cancelTransaction()).toBe(final);
    } else {
      expect(history.undo()).toBe(start);
      expect(history.undo()).toBe(first);
      expect(history.canUndo).toBe(false);
      expect(history.redo()).toBe(start);
      expect(history.redo()).toBe(final);
    }
  });
});
