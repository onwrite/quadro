export type { AffineMatrix, Point, Rect, Size } from './geometry/types.js';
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
export type { ImageDocument, ImageGeometry, ImageSource } from './document/model.js';
export { createImageDocument, updateImageGeometry } from './document/model.js';
export type { ImageTransformPlan } from './document/transform.js';
export { planImageTransform } from './document/transform.js';
export type { ImageHistory } from './document/history.js';
export { createImageHistory } from './document/history.js';
