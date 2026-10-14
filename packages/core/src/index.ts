export type { AffineMatrix, Point, Rect } from './geometry/types.js';
export {
  identityMatrix,
  invertMatrix,
  multiplyMatrices,
  rotationMatrix,
  scaleMatrix,
  transformPoint,
  translationMatrix,
} from './geometry/matrix.js';
export {
  containsPoint,
  intersectRects,
  normalizeRect,
  transformRect,
  unionRects,
} from './geometry/rectangle.js';
export { convertPoint, coordinateTransform } from './geometry/coordinates.js';
