import type { AffineMatrix, Point } from './types.js';

export function identityMatrix(): AffineMatrix {
  return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
}

export function translationMatrix(x: number, y: number): AffineMatrix {
  return { a: 1, b: 0, c: 0, d: 1, e: x, f: y };
}

/** Scales around the origin. Negative factors reflect; zero factors collapse. */
export function scaleMatrix(x: number, y: number = x): AffineMatrix {
  return { a: x, b: 0, c: 0, d: y, e: 0, f: 0 };
}

/** Rotates around the origin in radians; positive angles are clockwise in y-down coordinates. */
export function rotationMatrix(radians: number): AffineMatrix {
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return { a: cosine, b: sine, c: -sine, d: cosine, e: 0, f: 0 };
}

/** Returns left × right: right is applied first, then left. */
export function multiplyMatrices(left: AffineMatrix, right: AffineMatrix): AffineMatrix {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  };
}

/**
 * Returns the inverse. Throws RangeError for a singular matrix or non-finite
 * inversion arithmetic. No epsilon cutoff is used, so small scales remain invertible.
 */
export function invertMatrix(matrix: AffineMatrix): AffineMatrix {
  const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
  if (determinant === 0 || !Number.isFinite(determinant)) {
    throw new RangeError('Matrix has no finite inverse.');
  }

  const a = matrix.d / determinant;
  const b = -matrix.b / determinant;
  const c = -matrix.c / determinant;
  const d = matrix.a / determinant;
  const e = -(a * matrix.e + c * matrix.f);
  const f = -(b * matrix.e + d * matrix.f);

  if (![a, b, c, d, e, f].every(Number.isFinite)) {
    throw new RangeError('Matrix has no finite inverse.');
  }
  return { a, b, c, d, e, f };
}

/** Applies a transform without changing the input point or matrix. */
export function transformPoint(point: Point, matrix: AffineMatrix): Point {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}
