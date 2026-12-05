import { describe, expect, it } from 'vitest';
import {
  addAnnotation, createImageDocument, createImageHistory, identityMatrix, multiplyMatrices,
  planImageTransform, removeAnnotation, reorderAnnotation, rotationMatrix, scaleMatrix,
  transformPoint, translationMatrix, updateAnnotation, updateImageGeometry,
} from '../src/index.js';
import type { Annotation, ImageDocument, ImageGeometry, LineAnnotation, PathAnnotation, RectangleAnnotation, TextAnnotation } from '../src/index.js';

const source = { id: 'original', width: 400, height: 300 };

function rectangle(id = 'rectangle'): RectangleAnnotation {
  return {
    type: 'rectangle', id, rect: { x: 0, y: 0, width: 10, height: 20 },
    transform: translationMatrix(30, 40), opacity: 1,
    fill: { r: 255, g: 20, b: 0, a: 0.5 },
    stroke: { color: { r: 0, g: 0, b: 0, a: 1 }, width: 2 },
  };
}

function line(id = 'line'): LineAnnotation {
  return {
    type: 'line', id, start: { x: 0, y: 0 }, end: { x: 10, y: 5 },
    transform: translationMatrix(50, 60), opacity: 0.8,
    stroke: { color: { r: 20, g: 40, b: 100, a: 1 }, width: 1.5 },
  };
}

function text(): TextAnnotation {
  return { type: 'text', id: 'text', text: 'Olá 世界', position: { x: 5, y: 8 }, fontSize: 24,
    fill: { r: 245, g: 220, b: 200, a: 0.8 }, opacity: 0.75, transform: translationMatrix(30, 40) };
}

function path(id = 'path'): PathAnnotation {
  return {
    type: 'path', id,
    points: [{ x: 0, y: 0 }, { x: 10, y: 6 }, { x: 18, y: 2 }],
    transform: translationMatrix(40, 50), opacity: 0.9,
    stroke: { color: { r: 255, g: 134, b: 27, a: 1 }, width: 6 },
  };
}

describe('annotation documents', () => {
  it('copies and freezes the complete scene and restores it without losing data', () => {
    const input = rectangle();
    const annotations = [input, line()];
    const document = createImageDocument(source, {}, annotations);
    Reflect.set(input.rect, 'width', 999);
    Reflect.set(input.transform, 'e', 999);
    Reflect.set(input.fill!, 'r', 0);
    Reflect.set(input.stroke!.color, 'a', 0);
    annotations.length = 0;
    const stored = document.annotations[0]!;
    if (stored.type !== 'rectangle') throw new Error('Expected a rectangle.');
    expect(stored).toEqual(rectangle());
    expect(Reflect.set(document.annotations, '0', line())).toBe(false);
    expect(Reflect.set(stored.transform, 'e', 100)).toBe(false);
    expect(Reflect.set(stored.stroke!, 'width', 100)).toBe(false);
    expect(Reflect.set(stored.stroke!.color, 'b', 100)).toBe(false);
    expect(updateImageGeometry(JSON.parse(JSON.stringify(document)) as ImageDocument, {})).toEqual(document);
    expect(createImageDocument(source).annotations).toEqual([]);
  });

  it('restores an empty scene for legacy documents while rejecting malformed scene data', () => {
    const document = createImageDocument(source);
    const legacy = { source: document.source, geometry: document.geometry } as ImageDocument;
    expect(createImageHistory(legacy).document).toEqual(document);
    expect(updateImageGeometry(legacy, {})).toEqual(document);
    const invalid = { ...document, annotations: null } as unknown as ImageDocument;
    expect(() => planImageTransform(invalid)).toThrow(TypeError);
    expect(() => createImageHistory(invalid)).toThrow(TypeError);
    expect(() => createImageDocument(source, {}, new Array<Annotation>(1))).toThrow(TypeError);
  });

  it('adds, replaces, reorders in both directions, and removes leaves immutably', () => {
    const original = createImageDocument(source);
    const first = addAnnotation(original, rectangle('a'));
    const second = addAnnotation(first, line('b'));
    const third = addAnnotation(second, rectangle('c'));
    const changed = updateAnnotation(third, { ...line('b'), end: { x: 12, y: 8 } });
    expect(changed.annotations.map((annotation) => annotation.id)).toEqual(['a', 'b', 'c']);
    expect(changed.annotations[1]).toEqual({ ...line('b'), end: { x: 12, y: 8 } });
    const forward = reorderAnnotation(changed, 'a', 2);
    expect(forward.annotations.map((annotation) => annotation.id)).toEqual(['b', 'c', 'a']);
    const backward = reorderAnnotation(forward, 'a', 0);
    expect(backward.annotations).toEqual(changed.annotations);
    const removed = removeAnnotation(forward, 'b');
    expect(removed.annotations.map((annotation) => annotation.id)).toEqual(['c', 'a']);
    expect(removed.geometry).toEqual(original.geometry);
    expect(original.annotations).toEqual([]);
    expect(second.annotations).toEqual([rectangle('a'), line('b')]);
  });

  it('rejects duplicate/missing ids and invalid final indices without changing the input', () => {
    const document = createImageDocument(source, {}, [rectangle(), line()]);
    const saved = JSON.stringify(document);
    expect(() => addAnnotation(document, rectangle())).toThrow(RangeError);
    expect(() => updateAnnotation(document, line('missing'))).toThrow(RangeError);
    expect(() => removeAnnotation(document, 'missing')).toThrow(RangeError);
    expect(() => reorderAnnotation(document, 'missing', 0)).toThrow(RangeError);
    for (const index of [-1, 0.5, 2]) {
      expect(() => reorderAnnotation(document, 'line', index)).toThrow(RangeError);
    }
    expect(JSON.stringify(document)).toBe(saved);
  });

  it.each([
    { name: 'unsupported kind', node: { ...rectangle(), type: 'ellipse' } },
    { name: 'empty id', node: { ...rectangle(), id: ' ' } },
    { name: 'non-finite transform', node: { ...line(), transform: translationMatrix(Infinity, 0) } },
    { name: 'singular transform', node: { ...line(), transform: scaleMatrix(0) } },
    { name: 'empty rectangle', node: { ...rectangle(), rect: { x: 0, y: 0, width: 0, height: 10 } } },
    { name: 'empty line', node: { ...line(), end: { x: 0, y: 0 } } },
    { name: 'invalid opacity', node: { ...line(), opacity: 1.1 } },
    { name: 'invalid color', node: { ...rectangle(), fill: { r: 0.5, g: 0, b: 0, a: 1 } } },
    { name: 'invalid alpha', node: { ...rectangle(), fill: { r: 0, g: 0, b: 0, a: 2 } } },
    { name: 'invalid stroke', node: { ...line(), stroke: { ...line().stroke, width: 0 } } },
    { name: 'missing paints', node: { ...rectangle(), fill: null, stroke: null } },
    { name: 'coordinate overflow', node: {
      ...rectangle(), transform: scaleMatrix(2), rect: { x: 1e308, y: 0, width: 1, height: 1 },
    } },
    { name: 'empty path', node: { ...path(), points: [] } },
    { name: 'non-finite path point', node: { ...path(), points: [{ x: 0, y: 0 }, { x: NaN, y: 5 }] } },
    { name: 'invalid path stroke', node: { ...path(), stroke: { ...path().stroke, width: 0 } } },
  ])('rejects malformed scene data: $name', ({ node }) => {
    expect(() => createImageDocument(source, {}, [node as Annotation])).toThrow();
  });
});

describe('annotation anchoring', () => {
  const oldGeometry: Partial<ImageGeometry> = {
    crop: { x: 10, y: 20, width: 300, height: 200 }, rotation: 0.31,
    flipY: true, outputSize: { width: 150, height: 100 },
  };

  it.each<Partial<ImageGeometry>>([
    { crop: { x: 50, y: 60, width: 100, height: 80 } },
    { flipX: true },
    { flipY: false },
    { rotation: Math.PI / 2 },
    { outputSize: { width: 640, height: 480 } },
    { crop: { x: 20, y: 30, width: 250, height: 180 }, rotation: -0.42, flipX: true, outputSize: { width: 90, height: 150 } },
  ])('preserves rectangle corners and line endpoints in source space through %j', (changes) => {
    const oldPlan = planImageTransform(createImageDocument(source, oldGeometry));
    const rectangleToSource = multiplyMatrices(translationMatrix(40, 50), rotationMatrix(Math.PI / 6));
    const lineToSource = multiplyMatrices(translationMatrix(100, 150), scaleMatrix(2, 3));
    const box = { ...rectangle(), transform: multiplyMatrices(oldPlan.sourceToOutput, rectangleToSource) };
    const segment = { ...line(), transform: multiplyMatrices(oldPlan.sourceToOutput, lineToSource) };
    const before = createImageDocument(source, oldGeometry, [box, segment]);
    const saved = JSON.stringify(before);
    const after = updateImageGeometry(before, changes);
    const newPlan = planImageTransform(after);
    const localPoints = [
      [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 20 }, { x: 10, y: 20 }],
      [segment.start, segment.end],
    ];
    for (const [index, placement] of [rectangleToSource, lineToSource].entries()) {
      const annotation = after.annotations[index]!;
      expect(annotation.id).toBe(before.annotations[index]!.id);
      expect(annotation).toMatchObject({ stroke: index === 0 ? box.stroke : segment.stroke });
      expect(annotation.opacity).toBe(before.annotations[index]!.opacity);
      for (const point of localPoints[index]!) {
        const outputPoint = transformPoint(point, annotation.transform);
        const recoveredSource = transformPoint(outputPoint, newPlan.outputToSource);
        const expectedSource = transformPoint(point, placement);
        expect(recoveredSource.x).toBeCloseTo(expectedSource.x, 8);
        expect(recoveredSource.y).toBeCloseTo(expectedSource.y, 8);
      }
    }
    expect(after.annotations[0]).toMatchObject({ rect: box.rect, fill: box.fill });
    expect(after.annotations[1]).toMatchObject({ start: segment.start, end: segment.end });
    expect(JSON.stringify(before)).toBe(saved);
  });

  it('retains nodes outside a crop and recovers their placement when the crop expands', () => {
    const before = createImageDocument(source, {}, [rectangle()]);
    const cropped = updateImageGeometry(before, { crop: { x: 100, y: 100, width: 50, height: 50 } });
    expect(cropped.annotations[0]!.transform).toEqual(translationMatrix(-70, -60));
    expect(updateImageGeometry(cropped, { crop: before.geometry.crop }).annotations).toEqual(before.annotations);
  });

  it('skips inverse round trips on unchanged geometry and rejects remapping overflow atomically', () => {
    const before = createImageDocument(source, oldGeometry, [rectangle()]);
    expect(updateImageGeometry(before, {}).annotations).toEqual(before.annotations);
    expect(updateImageGeometry(before, { rotation: before.geometry.rotation }).annotations).toEqual(before.annotations);
    const enormous = createImageDocument(source, {}, [{ ...line(), transform: translationMatrix(1e308, 0) }]);
    const saved = JSON.stringify(enormous);
    expect(() => updateImageGeometry(enormous, { outputSize: { width: 800, height: 600 } })).toThrow(RangeError);
    expect(JSON.stringify(enormous)).toBe(saved);
  });
});

describe('text annotations', () => {
  it('copies and freezes text styling and position, preserving Unicode and empty drafts through serialization', () => {
    const input = text();
    const document = createImageDocument(source, {}, [input]);
    Reflect.set(input.position, 'x', 999);
    Reflect.set(input.fill, 'r', 0);
    const node = document.annotations[0]!;
    expect(node).toEqual(text());
    if (node.type !== 'text') throw new Error('Expected text.');
    expect(Reflect.set(node.position, 'y', 10)).toBe(false);
    expect(Reflect.set(node.fill, 'a', 0)).toBe(false);
    expect(createImageHistory(JSON.parse(JSON.stringify(document)) as ImageDocument).document).toEqual(document);
    expect(updateAnnotation(document, { ...node, text: '' }).annotations[0]).toMatchObject({ text: '' });
  });

  it('rejects non-string/multiline text, invalid sizes, positions, and fills atomically', () => {
    const original = createImageDocument(source, {}, [text()]);
    const saved = JSON.stringify(original);
    for (const change of [
      { text: null }, { text: 'two\nlines' }, { text: 'two\rlines' }, { text: 'two\u2028lines' }, { text: 'two\u2029lines' },
      { fontSize: 0 }, { fontSize: -1 }, { fontSize: Infinity }, { fontSize: NaN },
      { position: { x: Infinity, y: 0 } }, { fill: { r: 256, g: 0, b: 0, a: 1 } },
    ]) expect(() => updateAnnotation(original, { ...text(), ...change } as TextAnnotation)).toThrow();
    expect(JSON.stringify(original)).toBe(saved);
  });

  it('records all text fields in history and groups typing drafts into one reversible step', () => {
    const history = createImageHistory(createImageDocument(source, {}, [text()]));
    let node = text();
    for (const change of [{ text: 'Changed' }, { fontSize: 36 }, { position: { x: 10, y: 20 } }, { fill: { r: 1, g: 2, b: 3, a: 1 } }]) {
      const before = history.document;
      node = { ...node, ...change };
      const after = history.commit(updateAnnotation(before, node));
      expect(after).not.toBe(before);
      expect(history.undo()).toBe(before);
      expect(history.commit(JSON.parse(JSON.stringify(before)) as ImageDocument)).toBe(before);
      expect(history.canRedo).toBe(true);
      expect(history.redo()).toBe(after);
    }
    const before = history.document;
    history.beginTransaction();
    history.commit(updateAnnotation(history.document, { ...node, text: 'Typing' }));
    history.commit(updateAnnotation(history.document, { ...node, text: 'Typing done' }));
    const after = history.commitTransaction();
    expect(history.undo()).toBe(before);
    expect(history.redo()).toBe(after);
  });

  it('anchors the text origin and basis to source content through crop, rotation, flip, and resize', () => {
    const original = createImageDocument(source, {}, [text()]);
    const edited = updateImageGeometry(original, { crop: { x: 10, y: 20, width: 250, height: 200 },
      rotation: 0.35, flipX: true, outputSize: { width: 200, height: 150 } });
    const node = edited.annotations[0]!;
    const outputToSource = planImageTransform(edited).outputToSource;
    for (const point of [text().position, { x: 6, y: 8 }, { x: 5, y: 9 }]) {
      const expected = transformPoint(point, text().transform);
      const actual = transformPoint(transformPoint(point, node.transform), outputToSource);
      expect(actual.x).toBeCloseTo(expected.x, 8);
      expect(actual.y).toBeCloseTo(expected.y, 8);
    }
    expect(node).toMatchObject({ text: text().text, position: text().position, fontSize: 24, fill: text().fill });
  });
});

describe('path annotations', () => {
  it('copies and freezes path points and stroke, supporting single-point dots and serialization', () => {
    const input = path();
    const document = createImageDocument(source, {}, [input]);
    Reflect.set(input.points[0]!, 'x', 999);
    Reflect.set(input.stroke.color, 'r', 0);
    const node = document.annotations[0]!;
    expect(node).toEqual(path());
    if (node.type !== 'path') throw new Error('Expected path.');
    expect(Reflect.set(node.points, '0', { x: 1, y: 1 })).toBe(false);
    expect(Reflect.set(node.points[0]!, 'y', 10)).toBe(false);
    expect(Reflect.set(node.stroke, 'width', 20)).toBe(false);
    expect(createImageHistory(JSON.parse(JSON.stringify(document)) as ImageDocument).document).toEqual(document);
    const dot = updateAnnotation(document, { ...node, points: [{ x: 4, y: 7 }] });
    expect(dot.annotations[0]).toMatchObject({ points: [{ x: 4, y: 7 }] });
  });

  it('anchors path points to source content through crop, rotation, flip, and resize and tracks history edits', () => {
    const original = createImageDocument(source, {}, [path()]);
    const edited = updateImageGeometry(original, {
      crop: { x: 10, y: 20, width: 250, height: 200 },
      rotation: 0.35, flipX: true, outputSize: { width: 200, height: 150 },
    });
    const node = edited.annotations[0]!;
    if (node.type !== 'path') throw new Error('Expected path.');
    const outputToSource = planImageTransform(edited).outputToSource;
    for (const point of path().points) {
      const expected = transformPoint(point, path().transform);
      const actual = transformPoint(transformPoint(point, node.transform), outputToSource);
      expect(actual.x).toBeCloseTo(expected.x, 8);
      expect(actual.y).toBeCloseTo(expected.y, 8);
    }
    expect(node.stroke).toEqual(path().stroke);

    const history = createImageHistory(original);
    const baseline = history.document;
    const extended = history.commit(updateAnnotation(baseline, {
      ...path(),
      points: [...path().points, { x: 25, y: 10 }],
    }));
    expect(extended).not.toBe(baseline);
    expect(history.undo()).toBe(baseline);
    expect(history.commit(JSON.parse(JSON.stringify(baseline)) as ImageDocument)).toBe(baseline);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe(extended);
  });
});

describe('annotation history', () => {
  it('records scene-only edits and painter order while preserving redo on identical stored scenes', () => {
    let box = rectangle();
    let segment = line();
    const history = createImageHistory(createImageDocument(source, {}, [box, segment]));
    const snapshots = [history.document];
    function retain(document: ImageDocument): void { snapshots.push(history.commit(document)); }
    box = { ...box, fill: { ...box.fill!, a: 0.2 } };
    retain(updateAnnotation(history.document, box));
    segment = { ...segment, end: { x: 12, y: 5 } };
    retain(updateAnnotation(history.document, segment));
    box = { ...box, transform: { ...box.transform, c: 0.5 } };
    retain(updateAnnotation(history.document, box));
    segment = { ...segment, stroke: { ...segment.stroke, width: 3 } };
    retain(updateAnnotation(history.document, segment));
    box = { ...box, opacity: 0.3 };
    retain(updateAnnotation(history.document, box));
    retain(reorderAnnotation(history.document, 'line', 0));
    retain(removeAnnotation(history.document, 'rectangle'));
    retain(addAnnotation(history.document, box));
    expect(new Set(snapshots).size).toBe(snapshots.length);
    for (const snapshot of snapshots.slice(0, -1).reverse()) expect(history.undo()).toBe(snapshot);
    const baseline = history.document;
    expect(history.commit(JSON.parse(JSON.stringify(baseline)) as ImageDocument)).toBe(baseline);
    expect(history.commit(updateImageGeometry(baseline, {}))).toBe(baseline);
    expect(history.canRedo).toBe(true);
    for (const snapshot of snapshots.slice(1)) expect(history.redo()).toBe(snapshot);
  });

  it('restores geometry and remapped annotations together and rejects invalid restored scenes without losing redo', () => {
    const history = createImageHistory(createImageDocument(source, {}, [rectangle(), line()]));
    const original = history.document;
    const edited = history.commit(updateImageGeometry(original, { rotation: Math.PI / 2, flipX: true }));
    expect(history.undo()).toBe(original);
    const invalid = JSON.parse(JSON.stringify(original)) as ImageDocument;
    Reflect.set(invalid.annotations[0]!, 'transform', scaleMatrix(0));
    expect(() => history.commit(invalid)).toThrow(RangeError);
    expect(() => history.reset(invalid)).toThrow(RangeError);
    expect(history.document).toBe(original);
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe(edited);
    expect(history.document.annotations).toEqual(edited.annotations);
    expect(edited.annotations[0]!.transform).not.toEqual(identityMatrix());
  });
});
