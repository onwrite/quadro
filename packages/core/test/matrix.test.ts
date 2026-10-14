import { describe, expect, it } from 'vitest';
import {
  identityMatrix,
  invertMatrix,
  multiplyMatrices,
  rotationMatrix,
  scaleMatrix,
  transformPoint,
  translationMatrix,
} from '../src/index.js';
import type { AffineMatrix, Point } from '../src/index.js';

function expectPoint(actual: Point, expected: Point): void {
  expect(actual.x).toBeCloseTo(expected.x, 12);
  expect(actual.y).toBeCloseTo(expected.y, 12);
}

function expectMatrix(actual: AffineMatrix, expected: AffineMatrix): void {
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
    expect(actual[key]).toBeCloseTo(expected[key], 12);
  }
}

describe('affine matrices', () => {
  it('applies the right-hand matrix first, including translation', () => {
    const scale = Object.freeze(scaleMatrix(2, 3));
    const translation = Object.freeze(translationMatrix(10, -5));
    const point = Object.freeze({ x: 4, y: 2 });

    expect(transformPoint(point, multiplyMatrices(translation, scale))).toEqual({ x: 18, y: 1 });
    expect(transformPoint(point, multiplyMatrices(scale, translation))).toEqual({ x: 28, y: -9 });
  });

  it('composes general affine transforms with shear, reflection, and translation', () => {
    const left = { a: 2, b: -1, c: 3, d: 4, e: 5, f: -6 };
    const right = { a: -1, b: 2, c: 0.5, d: 3, e: -4, f: 7 };

    expect(multiplyMatrices(left, right)).toEqual({ a: 4, b: 9, c: 10, d: 11.5, e: 18, f: 26 });
    expectPoint(
      transformPoint({ x: 2, y: -3 }, multiplyMatrices(left, right)),
      transformPoint(transformPoint({ x: 2, y: -3 }, right), left),
    );
  });

  it('uses identity on either side without aliasing an input', () => {
    const matrix = Object.freeze({ a: 2, b: 1, c: -3, d: 4, e: 7, f: -9 });
    expect(multiplyMatrices(identityMatrix(), matrix)).toEqual(matrix);
    expect(multiplyMatrices(matrix, identityMatrix())).toEqual(matrix);
    expect(multiplyMatrices(matrix, identityMatrix())).not.toBe(matrix);
  });

  it('rotates clockwise in y-down coordinates using radians', () => {
    expectPoint(transformPoint({ x: 3, y: 0 }, rotationMatrix(Math.PI / 2)), { x: 0, y: 3 });
    expectPoint(transformPoint({ x: 0, y: 3 }, rotationMatrix(-Math.PI / 2)), { x: 3, y: 0 });
  });

  it('supports uniform scaling, reflection, and collapse', () => {
    const point = { x: 2, y: -3 };
    expect(transformPoint(point, scaleMatrix(4))).toEqual({ x: 8, y: -12 });
    expect(transformPoint(point, scaleMatrix(-2, 0))).toEqual({ x: -4, y: 0 });
  });

  it('round-trips a general affine transform and cancels it in either order', () => {
    const matrix = Object.freeze({ a: -2, b: 1, c: 0.5, d: 3, e: 17, f: -11 });
    const point = Object.freeze({ x: 13.25, y: -8.5 });
    const inverse = invertMatrix(matrix);

    expectPoint(transformPoint(transformPoint(point, matrix), inverse), point);
    expectMatrix(multiplyMatrices(matrix, inverse), identityMatrix());
    expectMatrix(multiplyMatrices(inverse, matrix), identityMatrix());
  });

  it('inverts small nonzero scales without an epsilon singularity cutoff', () => {
    const matrix = scaleMatrix(1e-12, -2e-12);
    const inverse = invertMatrix(matrix);
    expect(inverse.a).toBeCloseTo(1e12, 0);
    expect(inverse.d).toBeCloseTo(-5e11, 0);
    expectPoint(transformPoint(transformPoint({ x: 7, y: -2 }, matrix), inverse), { x: 7, y: -2 });
  });

  it.each([
    scaleMatrix(0, 1),
    { a: 1, b: 2, c: 2, d: 4, e: 10, f: 20 },
  ])('rejects a singular matrix: %j', (matrix) => {
    expect(() => invertMatrix(matrix)).toThrow(RangeError);
  });

  it.each([
    { ...identityMatrix(), a: NaN },
    { ...identityMatrix(), a: Infinity },
    { ...identityMatrix(), e: Infinity },
    scaleMatrix(Number.MIN_VALUE, 1),
  ])('rejects non-finite inversion arithmetic: %j', (matrix) => {
    expect(() => invertMatrix(matrix)).toThrow(RangeError);
  });
});
