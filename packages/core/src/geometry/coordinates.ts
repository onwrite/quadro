import { invertMatrix, multiplyMatrices, transformPoint } from './matrix.js';
import type { AffineMatrix, Point } from './types.js';

/**
 * Maps coordinates from one space to another. Both inputs map their respective
 * spaces into the same reference space. Throws RangeError if targetToReference cannot
 * be inverted. A collapsed source space is valid.
 *
 * Compute once and reuse with transformPoint/transformRect when converting many values.
 */
export function coordinateTransform(
  sourceToReference: AffineMatrix,
  targetToReference: AffineMatrix,
): AffineMatrix {
  return multiplyMatrices(invertMatrix(targetToReference), sourceToReference);
}

/** Converts a point between spaces whose transforms share a reference space. */
export function convertPoint(
  point: Point,
  sourceToReference: AffineMatrix,
  targetToReference: AffineMatrix,
): Point {
  return transformPoint(point, coordinateTransform(sourceToReference, targetToReference));
}
