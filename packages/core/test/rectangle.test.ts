import { describe, expect, it } from 'vitest';
import {
  containsPoint,
  intersectRects,
  multiplyMatrices,
  normalizeRect,
  rotationMatrix,
  scaleMatrix,
  transformRect,
  translationMatrix,
  unionRects,
} from '../src/index.js';
import type { Rect } from '../src/index.js';

function expectRect(actual: Rect, expected: Rect): void {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(actual[key]).toBeCloseTo(expected[key], 12);
  }
}

describe('rectangles', () => {
  it('normalizes signed drag dimensions without mutating the input', () => {
    const rect = Object.freeze({ x: 8, y: 9, width: -6, height: -4 });
    expect(normalizeRect(rect)).toEqual({ x: 2, y: 5, width: 6, height: 4 });
    expect(normalizeRect({ x: -2, y: 5, width: 6, height: -4 })).toEqual({ x: -2, y: 1, width: 6, height: 4 });
  });

  it('includes boundaries and excludes points beyond them', () => {
    const rect = { x: -4, y: -2, width: 8, height: 6 };
    expect(containsPoint(rect, { x: 0, y: 0 })).toBe(true);
    expect(containsPoint(rect, { x: -4, y: -2 })).toBe(true);
    expect(containsPoint(rect, { x: 4, y: 4 })).toBe(true);
    expect(containsPoint(rect, { x: 4.001, y: 0 })).toBe(false);
    expect(containsPoint(rect, { x: 0, y: -2.001 })).toBe(false);
    expect(containsPoint({ x: 1, y: 2, width: 0, height: 0 }, { x: 1, y: 2 })).toBe(true);
  });

  it('intersects overlapping and contained rectangles in either order', () => {
    const outer = Object.freeze({ x: -2, y: -3, width: 10, height: 8 });
    const overlapping = Object.freeze({ x: 4, y: 1, width: 9, height: 7 });
    const inner = { x: 0, y: 0, width: 2, height: 3 };

    expect(intersectRects(outer, overlapping)).toEqual({ x: 4, y: 1, width: 4, height: 4 });
    expect(intersectRects(overlapping, outer)).toEqual(intersectRects(outer, overlapping));
    expect(intersectRects(outer, inner)).toEqual(inner);
  });

  it.each([
    { x: 11, y: 0, width: 2, height: 2 },
    { x: 10, y: 0, width: 2, height: 2 },
    { x: 10, y: 10, width: 2, height: 2 },
    { x: 2, y: 2, width: 0, height: 4 },
    { x: 2, y: 2, width: 4, height: 0 },
  ])('returns null for disjoint, touching, or zero-area intersections: %j', (rect) => {
    expect(intersectRects({ x: 0, y: 0, width: 10, height: 10 }, rect)).toBeNull();
  });

  it('unites separated rectangles, including zero-area bounds', () => {
    const left = Object.freeze({ x: -5, y: 4, width: 2, height: 3 });
    const right = Object.freeze({ x: 8, y: -2, width: 0, height: 0 });
    expect(unionRects(left, right)).toEqual({ x: -5, y: -2, width: 13, height: 9 });
    expect(unionRects(right, left)).toEqual(unionRects(left, right));
  });

  it('keeps dimensions non-negative after reflection and translation', () => {
    const rect = Object.freeze({ x: 2, y: 3, width: 4, height: 5 });
    const matrix = Object.freeze(multiplyMatrices(translationMatrix(10, 20), scaleMatrix(-2, 3)));
    expect(transformRect(rect, matrix)).toEqual({ x: -2, y: 29, width: 8, height: 15 });
  });

  it('includes all four corners after rotation, even when opposite corners align', () => {
    const diagonal = Math.SQRT2;
    expectRect(
      transformRect({ x: 0, y: 0, width: 2, height: 2 }, rotationMatrix(Math.PI / 4)),
      { x: -diagonal, y: 0, width: 2 * diagonal, height: 2 * diagonal },
    );
  });

  it('bounds sheared rectangles and collapsed dimensions', () => {
    const rect = { x: 1, y: 2, width: 4, height: 3 };
    expect(transformRect(rect, { a: 1, b: 0, c: -2, d: 1, e: 0, f: 0 })).toEqual({
      x: -9, y: 2, width: 10, height: 3,
    });
    expect(transformRect(rect, scaleMatrix(0, 2))).toEqual({ x: 0, y: 4, width: 0, height: 6 });
  });
});
