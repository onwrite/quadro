import { describe, expect, it } from 'vitest';
import {
  coordinateTransform,
  createImageDocument,
  planImageTransform,
  transformPoint,
  transformRect,
  updateImageGeometry,
} from '../src/index.js';
import type { ImageDocument, Point } from '../src/index.js';

function expectPoint(actual: Point, expected: Point): void {
  expect(actual.x).toBeCloseTo(expected.x, 12);
  expect(actual.y).toBeCloseTo(expected.y, 12);
}

const source = { id: 'original', width: 400, height: 300 };
const crop = { x: 10, y: 20, width: 120, height: 80 };

describe('image transform planning', () => {
  it('rebases the selected source region to the output origin', () => {
    const plan = planImageTransform(createImageDocument(source, { crop }));
    expect(plan.sourceRect).toEqual(crop);
    expect(plan.outputSize).toEqual({ width: 120, height: 80 });
    expect(transformPoint({ x: 10, y: 20 }, plan.sourceToOutput)).toEqual({ x: 0, y: 0 });
    expect(transformPoint({ x: 130, y: 100 }, plan.sourceToOutput)).toEqual({ x: 120, y: 80 });
    expect(transformPoint({ x: 0, y: 0 }, plan.outputToSource)).toEqual({ x: 10, y: 20 });
  });

  it.each([
    { rotation: Math.PI / 2, size: { width: 80, height: 120 }, origin: { x: 80, y: 0 } },
    { rotation: -Math.PI / 2, size: { width: 80, height: 120 }, origin: { x: 0, y: 120 } },
    { rotation: Math.PI, size: { width: 120, height: 80 }, origin: { x: 120, y: 80 } },
    { rotation: 3 * Math.PI / 2, size: { width: 80, height: 120 }, origin: { x: 0, y: 120 } },
    { rotation: 2 * Math.PI, size: { width: 120, height: 80 }, origin: { x: 0, y: 0 } },
  ])('uses exact quarter turns without adding a pixel: $rotation', ({ rotation, size, origin }) => {
    const plan = planImageTransform(createImageDocument(source, { crop, rotation }));
    expect(plan.outputSize).toEqual(size);
    expect(transformPoint({ x: crop.x, y: crop.y }, plan.sourceToOutput)).toEqual(origin);
    expect(transformRect(crop, plan.sourceToOutput)).toEqual({ x: 0, y: 0, ...size });
  });

  it.each([
    { flipX: true, flipY: false, origin: { x: 120, y: 0 } },
    { flipX: false, flipY: true, origin: { x: 0, y: 80 } },
    { flipX: true, flipY: true, origin: { x: 120, y: 80 } },
  ])('mirrors within cropped source axes: x=$flipX y=$flipY', ({ flipX, flipY, origin }) => {
    const plan = planImageTransform(createImageDocument(source, { crop, flipX, flipY }));
    expect(plan.outputSize).toEqual({ width: 120, height: 80 });
    expect(transformPoint({ x: crop.x, y: crop.y }, plan.sourceToOutput)).toEqual(origin);
  });

  it('applies crop, source-axis flips, rotation, then exact output resize', () => {
    const plan = planImageTransform(createImageDocument(source, {
      crop, flipX: true, rotation: Math.PI / 2, outputSize: { width: 160, height: 60 },
    }));
    expect(plan.outputSize).toEqual({ width: 160, height: 60 });
    expect(transformPoint({ x: 10, y: 20 }, plan.sourceToOutput)).toEqual({ x: 160, y: 60 });
    expect(transformPoint({ x: 130, y: 20 }, plan.sourceToOutput)).toEqual({ x: 160, y: 0 });
    expect(transformPoint({ x: 10, y: 100 }, plan.sourceToOutput)).toEqual({ x: 0, y: 60 });
    expect(transformPoint({ x: 130, y: 100 }, plan.sourceToOutput)).toEqual({ x: 0, y: 0 });
  });

  it('rounds arbitrary rotation bounds up to pixels without stretching the content', () => {
    const plan = planImageTransform(createImageDocument({ id: 'square', width: 2, height: 2 }, {
      rotation: Math.PI / 4,
    }));
    expect(plan.outputSize).toEqual({ width: 3, height: 3 });
    expectPoint(transformPoint({ x: 0, y: 0 }, plan.sourceToOutput), { x: Math.SQRT2, y: 0 });
    expectPoint(transformPoint({ x: 2, y: 0 }, plan.sourceToOutput), { x: 2 * Math.SQRT2, y: Math.SQRT2 });
  });

  it('preserves large finite rotations when division rounds to an integer quarter-turn count', () => {
    const rotation = 1e16;
    const plan = planImageTransform(createImageDocument({ id: 'large-angle', width: 100, height: 100 }, {
      rotation,
    }));
    expect(plan.sourceToOutput.a).toBeCloseTo(Math.cos(rotation), 12);
    expect(plan.sourceToOutput.b).toBeCloseTo(Math.sin(rotation), 12);
    expect(plan.outputSize).toEqual({ width: 141, height: 141 });
  });

  it('preserves fractional crop geometry while rounding only natural canvas dimensions', () => {
    const fractionalCrop = { x: 0.25, y: 0.5, width: 1.5, height: 2.25 };
    const plan = planImageTransform(createImageDocument(source, { crop: fractionalCrop }));
    expect(plan.outputSize).toEqual({ width: 2, height: 3 });
    expect(transformPoint({ x: 1.75, y: 2.75 }, plan.sourceToOutput)).toEqual({ x: 1.5, y: 2.25 });
  });

  it('round-trips source/output points after general rotation, flips, and resizing', () => {
    const document = createImageDocument(source, {
      crop, rotation: 0.37, flipY: true, outputSize: { width: 37, height: 59 },
    });
    const serialized = JSON.stringify(document);
    const plan = planImageTransform(document);
    const point = { x: 37.5, y: 40.125 };
    expectPoint(transformPoint(transformPoint(point, plan.sourceToOutput), plan.outputToSource), point);
    expect(JSON.stringify(document)).toBe(serialized);
    expect(Reflect.set(plan.sourceRect, 'x', 100)).toBe(false);
  });

  it('remaps output points across geometry edits while preserving their source anchor', () => {
    const before = createImageDocument(source, { crop });
    const after = updateImageGeometry(before, {
      flipX: true, rotation: Math.PI / 2, outputSize: { width: 160, height: 60 },
    });
    const beforePlan = planImageTransform(before);
    const afterPlan = planImageTransform(after);
    const oldToNewOutput = coordinateTransform(beforePlan.outputToSource, afterPlan.outputToSource);
    const oldPoint = { x: 20, y: 30 };
    const newPoint = transformPoint(oldPoint, oldToNewOutput);
    expect(newPoint).toEqual({ x: 100, y: 50 });
    expect(transformPoint(newPoint, afterPlan.outputToSource)).toEqual(
      transformPoint(oldPoint, beforePlan.outputToSource),
    );
  });

  it('validates restored geometry and rejects unrepresentable natural output dimensions', () => {
    const invalid: ImageDocument = {
      source,
      geometry: { ...createImageDocument(source).geometry, crop: { ...crop, width: 500 } },
      annotations: [],
      adjustments: { brightness: 1, contrast: 1, saturation: 1, exposure: 0 },
      filter: null,
      background: null,
    };
    expect(() => planImageTransform(invalid)).toThrow(RangeError);
    const oversized = createImageDocument({
      id: 'oversized', width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER,
    }, { rotation: Math.PI / 4 });
    expect(() => planImageTransform(oversized)).toThrow(RangeError);
  });
});
