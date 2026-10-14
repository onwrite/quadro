import { transformPoint } from './matrix.js';
import type { AffineMatrix, Point, Rect } from './types.js';

/** Converts signed dimensions to non-negative dimensions without changing the covered area. */
export function normalizeRect(rect: Rect): Rect {
  return {
    x: rect.width < 0 ? rect.x + rect.width : rect.x,
    y: rect.height < 0 ? rect.y + rect.height : rect.y,
    width: Math.abs(rect.width),
    height: Math.abs(rect.height),
  };
}

/** Includes boundary points, including the boundary of a zero-area rectangle. */
export function containsPoint(rect: Rect, point: Point): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/** Returns the positive-area intersection; disjoint or touching rectangles return null. */
export function intersectRects(left: Rect, right: Rect): Rect | null {
  const x = Math.max(left.x, right.x);
  const y = Math.max(left.y, right.y);
  const width = Math.min(left.x + left.width, right.x + right.width) - x;
  const height = Math.min(left.y + left.height, right.y + right.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** Returns the smallest axis-aligned rectangle containing both inputs. */
export function unionRects(left: Rect, right: Rect): Rect {
  const x = Math.min(left.x, right.x);
  const y = Math.min(left.y, right.y);
  return {
    x,
    y,
    width: Math.max(left.x + left.width, right.x + right.width) - x,
    height: Math.max(left.y + left.height, right.y + right.height) - y,
  };
}

/**
 * Returns the axis-aligned bounds of all four transformed corners. Rotation and
 * shear can enlarge these bounds; this does not preserve an oriented rectangle.
 */
export function transformRect(rect: Rect, matrix: AffineMatrix): Rect {
  const topLeft = transformPoint(rect, matrix);
  const topRight = transformPoint({ x: rect.x + rect.width, y: rect.y }, matrix);
  const bottomLeft = transformPoint({ x: rect.x, y: rect.y + rect.height }, matrix);
  const bottomRight = transformPoint(
    { x: rect.x + rect.width, y: rect.y + rect.height },
    matrix,
  );
  const x = Math.min(topLeft.x, topRight.x, bottomLeft.x, bottomRight.x);
  const y = Math.min(topLeft.y, topRight.y, bottomLeft.y, bottomRight.y);
  return {
    x,
    y,
    width: Math.max(topLeft.x, topRight.x, bottomLeft.x, bottomRight.x) - x,
    height: Math.max(topLeft.y, topRight.y, bottomLeft.y, bottomRight.y) - y,
  };
}
