import { describe, expect, it } from 'vitest';
import { createImageDocument, planImageTransform, updateImageGeometry } from '../src/index.js';
import type { ImageDocument, ImageGeometry, ImageSource, Rect } from '../src/index.js';

const source: ImageSource = { id: 'original', width: 400, height: 300 };

describe('image documents', () => {
  it('creates a full-image default and retains prior snapshots across updates', () => {
    const before = createImageDocument(source);
    const after = updateImageGeometry(before, { crop: { x: 10, y: 20, width: 120, height: 80 }, flipX: true });

    expect(before.geometry).toEqual({
      crop: { x: 0, y: 0, width: 400, height: 300 },
      rotation: 0, flipX: false, flipY: false, outputSize: null,
    });
    expect(after.geometry).toEqual({
      crop: { x: 10, y: 20, width: 120, height: 80 },
      rotation: 0, flipX: true, flipY: false, outputSize: null,
    });
    expect(after.source).toEqual(before.source);
    expect(planImageTransform(before).outputSize).toEqual({ width: 400, height: 300 });
    expect(planImageTransform(after).outputSize).toEqual({ width: 120, height: 80 });
  });

  it('copies caller-owned objects and protects nested snapshots from mutation', () => {
    const inputSource = { ...source };
    const crop = { x: 10, y: 20, width: 120, height: 80 };
    const outputSize = { width: 60, height: 40 };
    const document = createImageDocument(inputSource, { crop, outputSize });
    inputSource.width = 900;
    crop.x = 99;
    outputSize.width = 500;

    expect(document.source.width).toBe(400);
    expect(document.geometry.crop.x).toBe(10);
    expect(document.geometry.outputSize?.width).toBe(60);
    expect(Reflect.set(document.source, 'width', 900)).toBe(false);
    expect(Reflect.set(document.geometry, 'rotation', 1)).toBe(false);
    expect(Reflect.set(document.geometry.crop, 'width', 999)).toBe(false);
    expect(Reflect.set(document.geometry.outputSize!, 'height', 999)).toBe(false);
  });

  it('restores serialized edits into a validated snapshot with the same transform semantics', () => {
    const document = createImageDocument(source, {
      crop: { x: 10.5, y: 20.25, width: 120.5, height: 80.25 },
      rotation: 0.7, flipY: true, outputSize: { width: 160, height: 90 },
    });
    const serialized = JSON.stringify(document);
    const parsed = JSON.parse(serialized) as ImageDocument;
    const restored = updateImageGeometry(parsed, {});
    expect(restored).toEqual(document);
    expect(planImageTransform(restored)).toEqual(planImageTransform(document));
    expect(JSON.stringify(document)).toBe(serialized);
  });

  it('accepts fractional crops that end exactly at the source edge', () => {
    const crop = { x: 99.9, y: 99.9, width: 0.1, height: 0.1 };
    const document = createImageDocument({ id: 'edge', width: 100, height: 100 }, { crop });
    expect(document.geometry.crop).toEqual(crop);
    expect(planImageTransform(document).outputSize).toEqual({ width: 1, height: 1 });
  });

  it('rejects incomplete restored documents instead of filling default edits', () => {
    const serialized = JSON.stringify(createImageDocument(source, { rotation: 0.7, flipX: true }));
    const missingGeometry = JSON.parse(serialized) as ImageDocument;
    Reflect.deleteProperty(missingGeometry, 'geometry');
    expect(() => planImageTransform(missingGeometry)).toThrow(TypeError);
    expect(() => updateImageGeometry(missingGeometry, {})).toThrow(TypeError);

    for (const field of ['crop', 'rotation', 'flipX', 'flipY', 'outputSize'] as const) {
      const restored = JSON.parse(serialized) as ImageDocument;
      Reflect.deleteProperty(restored.geometry, field);
      expect(() => planImageTransform(restored)).toThrow();
      expect(() => updateImageGeometry(restored, {})).toThrow();
    }
  });

  it.each([
    { ...source, width: 0 },
    { ...source, height: 1.5 },
    { ...source, width: Infinity },
    { ...source, height: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid source pixel dimensions: %j', (invalidSource) => {
    expect(() => createImageDocument(invalidSource)).toThrow(RangeError);
  });

  it.each<Rect>([
    { x: -1, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: 0, height: 10 },
    { x: 0, y: 0, width: 10, height: -1 },
    { x: 390, y: 0, width: 11, height: 10 },
    { x: 0, y: 290, width: 10, height: 11 },
    { x: NaN, y: 0, width: 10, height: 10 },
    { x: 400, y: 0, width: Number.EPSILON, height: 10 },
  ])('rejects non-finite, empty, or out-of-source crops: %j', (crop) => {
    const before = createImageDocument(source);
    expect(() => updateImageGeometry(before, { crop })).toThrow(RangeError);
    expect(before.geometry.crop).toEqual({ x: 0, y: 0, width: 400, height: 300 });
  });

  it('rejects invalid identity, rotation, flags, and output dimensions', () => {
    expect(() => createImageDocument({ ...source, id: ' ' })).toThrow(TypeError);
    expect(() => createImageDocument(source, { rotation: NaN })).toThrow(RangeError);
    expect(() => createImageDocument(source, { flipX: 1 } as unknown as Partial<ImageGeometry>)).toThrow(TypeError);
    expect(() => createImageDocument(source, { outputSize: { width: -1, height: 20 } })).toThrow(RangeError);
    expect(() => createImageDocument(source, { outputSize: { width: 20, height: 1.5 } })).toThrow(RangeError);
  });
});
