import { describe, expect, it } from 'vitest';
import {
  convertPoint,
  coordinateTransform,
  identityMatrix,
  multiplyMatrices,
  rotationMatrix,
  scaleMatrix,
  transformPoint,
  transformRect,
  translationMatrix,
} from '../src/index.js';

describe('coordinate conversion', () => {
  it('converts image coordinates to a viewport and back with zoom and pan', () => {
    const imageToReference = identityMatrix();
    const viewportToReference = multiplyMatrices(translationMatrix(-50, 25), scaleMatrix(0.5));
    const imagePoint = Object.freeze({ x: 20, y: 30 });

    expect(convertPoint(imagePoint, imageToReference, viewportToReference)).toEqual({ x: 140, y: 10 });
    expect(convertPoint({ x: 140, y: 10 }, viewportToReference, imageToReference)).toEqual(imagePoint);
  });

  it('converts between independently transformed spaces through their shared reference', () => {
    const source = Object.freeze(multiplyMatrices(translationMatrix(17, -4), rotationMatrix(0.7)));
    const target = Object.freeze(multiplyMatrices(translationMatrix(-8, 13), scaleMatrix(-2, 3)));
    const point = Object.freeze({ x: 2, y: -5 });
    const converted = convertPoint(point, source, target);
    const referenceFromSource = transformPoint(point, source);
    const referenceFromTarget = transformPoint(converted, target);

    expect(referenceFromTarget.x).toBeCloseTo(referenceFromSource.x, 12);
    expect(referenceFromTarget.y).toBeCloseTo(referenceFromSource.y, 12);
    const roundTrip = convertPoint(converted, target, source);
    expect(roundTrip.x).toBeCloseTo(point.x, 12);
    expect(roundTrip.y).toBeCloseTo(point.y, 12);
  });

  it('preserves points when converting within the same space', () => {
    const space = { a: 2, b: 1, c: -1, d: 3, e: 9, f: -7 };
    const converted = convertPoint({ x: 4, y: 5 }, space, space);
    expect(converted.x).toBeCloseTo(4, 12);
    expect(converted.y).toBeCloseTo(5, 12);
  });

  it('provides a reusable transform for points and rectangle bounds', () => {
    const conversion = coordinateTransform(
      translationMatrix(5, -3),
      multiplyMatrices(translationMatrix(-10, 20), scaleMatrix(2)),
    );
    expect(transformPoint({ x: 1, y: 2 }, conversion)).toEqual({ x: 8, y: -10.5 });
    expect(transformPoint({ x: 3, y: 4 }, conversion)).toEqual({ x: 9, y: -9.5 });
    expect(transformRect({ x: 1, y: 2, width: 6, height: 8 }, conversion)).toEqual({
      x: 8, y: -10.5, width: 3, height: 4,
    });
  });

  it('allows a collapsed source space but rejects a singular target space', () => {
    const collapsed = multiplyMatrices(translationMatrix(5, 8), scaleMatrix(0));
    expect(convertPoint({ x: 2, y: 3 }, collapsed, identityMatrix())).toEqual({ x: 5, y: 8 });
    expect(() => coordinateTransform(identityMatrix(), collapsed)).toThrow(RangeError);
    expect(() => convertPoint({ x: 2, y: 3 }, identityMatrix(), collapsed)).toThrow(RangeError);
  });
});
