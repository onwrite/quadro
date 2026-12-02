import { describe, expect, it } from 'vitest';
import {
  createImageDocument, imageFilterNames, planImageTransform, updateImageAdjustments, updateImageFilter, updateImageGeometry,
} from '../src/index.js';
import type { ImageDocument, ImageGeometry, ImageSource, Rect } from '../src/index.js';

const source: ImageSource = { id: 'original', width: 400, height: 300 };

describe('image documents', () => {
  it('copies and serializes immutable pixel adjustments independently of geometry and restores neutral legacy values', () => {
    const before = createImageDocument(source, { rotation: Math.PI / 2 });
    const patch = { brightness: 1.5, contrast: 0.5, saturation: 0.25, exposure: 1.25 };
    const after = updateImageAdjustments(before, patch);
    patch.brightness = patch.contrast = patch.saturation = patch.exposure = 0;
    expect(before.adjustments).toEqual({ brightness: 1, contrast: 1, saturation: 1, exposure: 0 });
    expect(after.adjustments).toEqual({ brightness: 1.5, contrast: 0.5, saturation: 0.25, exposure: 1.25 });
    expect(Reflect.set(after.adjustments, 'saturation', 0)).toBe(false);
    expect(planImageTransform(after)).toEqual(planImageTransform(before));
    const restored = JSON.parse(JSON.stringify(after)) as ImageDocument;
    expect(updateImageGeometry(restored, { flipX: true }).adjustments).toEqual(after.adjustments);
    expect(updateImageAdjustments(restored, {})).toEqual(after);
    Reflect.deleteProperty(restored.adjustments, 'exposure');
    expect(updateImageAdjustments(restored, {}).adjustments.exposure).toBe(0);
    Reflect.deleteProperty(restored.adjustments, 'saturation');
    expect(updateImageAdjustments(restored, {}).adjustments).toEqual({ brightness: 1.5, contrast: 0.5, saturation: 1, exposure: 0 });
    Reflect.deleteProperty(restored.adjustments, 'contrast');
    expect(updateImageAdjustments(restored, {}).adjustments).toEqual({ brightness: 1.5, contrast: 1, saturation: 1, exposure: 0 });
    expect(planImageTransform(restored)).toEqual(planImageTransform(before));
    Reflect.deleteProperty(restored, 'adjustments');
    expect(updateImageAdjustments(restored, {}).adjustments).toEqual({ brightness: 1, contrast: 1, saturation: 1, exposure: 0 });
  });

  it('rejects non-finite, out-of-range, and incomplete pixel adjustments without changing a snapshot', () => {
    const before = createImageDocument(source);
    for (const key of ['brightness', 'contrast', 'saturation'] as const) {
      for (const value of [-0.01, 2.01, NaN, Infinity]) {
        expect(() => updateImageAdjustments(before, { [key]: value })).toThrow(RangeError);
      }
    }
    for (const key of ['contrast', 'saturation', 'exposure'] as const) {
      for (const value of [undefined, null, '1']) {
        const invalid = JSON.parse(JSON.stringify(before)) as ImageDocument;
        Reflect.set(invalid.adjustments, key, value);
        expect(() => planImageTransform(invalid)).toThrow(RangeError);
      }
    }
    for (const exposure of [-2.01, 2.01, NaN, Infinity, -Infinity]) {
      expect(() => updateImageAdjustments(before, { exposure })).toThrow(RangeError);
    }
    for (const exposure of [-2, 2]) expect(updateImageAdjustments(before, { exposure }).adjustments.exposure).toBe(exposure);
    const restored = JSON.parse(JSON.stringify(before)) as ImageDocument;
    Reflect.deleteProperty(restored.adjustments, 'brightness');
    expect(() => planImageTransform(restored)).toThrow(RangeError);
    expect(before.adjustments.brightness).toBe(1);
  });

  it('applies, serializes, and removes a frozen filter without touching other edits, and reads legacy snapshots as unfiltered', () => {
    const before = updateImageAdjustments(createImageDocument(source, { rotation: Math.PI / 2 }), { brightness: 1.2 });
    expect(before.filter).toBeNull();
    const look = { name: 'film' as const, strength: 0.4 };
    const after = updateImageFilter(before, look);
    look.strength = 1;
    expect(after.filter).toEqual({ name: 'film', strength: 0.4 });
    expect(Reflect.set(after.filter!, 'strength', 1)).toBe(false);
    expect(after.adjustments).toEqual(before.adjustments);
    expect(planImageTransform(after)).toEqual(planImageTransform(before));
    expect(before.filter).toBeNull();
    const restored = JSON.parse(JSON.stringify(after)) as ImageDocument;
    expect(updateImageAdjustments(restored, {})).toEqual(after);
    expect(updateImageFilter(after, null)).toEqual(before);
    for (const name of imageFilterNames) {
      for (const strength of [0, 1]) expect(updateImageFilter(before, { name, strength }).filter).toEqual({ name, strength });
    }
    Reflect.deleteProperty(restored, 'filter');
    expect(updateImageAdjustments(restored, {}).filter).toBeNull();
  });

  it('rejects unknown filter looks and out-of-range strengths without changing a snapshot', () => {
    const before = createImageDocument(source);
    for (const name of ['sepia', '', 'Film', undefined]) {
      expect(() => updateImageFilter(before, { name, strength: 1 } as never)).toThrow(TypeError);
    }
    expect(() => updateImageFilter(before, 'film' as never)).toThrow(TypeError);
    for (const strength of [-0.01, 1.01, NaN, Infinity, '1']) {
      expect(() => updateImageFilter(before, { name: 'mono', strength } as never)).toThrow(RangeError);
    }
    const restored = JSON.parse(JSON.stringify(updateImageFilter(before, { name: 'noir', strength: 1 }))) as ImageDocument;
    Reflect.set(restored.filter!, 'name', 'sepia');
    expect(() => planImageTransform(restored)).toThrow(TypeError);
    expect(before.filter).toBeNull();
  });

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
