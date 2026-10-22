import { identityMatrix, planImageTransform, transformPoint } from '@onwrite/quadro-core';
import type { AffineMatrix, ImageDocument, Point } from '@onwrite/quadro-core';
import { prepareAnnotationPaints } from './annotations.js';

export interface AnnotationHitTestOptions {
  /** Same output-to-bitmap transform as CanvasRenderOptions. Defaults to identity. */
  readonly outputToCanvas?: AffineMatrix;
  /** Non-negative distance from visible paint, in destination bitmap pixels. Defaults to 0. */
  readonly tolerance?: number;
}

/** Distance to a convex, possibly degenerate polygon. Boundaries are included. */
function distanceToPolygon(point: Point, polygon: readonly Point[]): number {
  const origin = polygon[0]!;
  let hasArea = false;
  let inside = true;
  let direction = 0;
  let distance = Infinity;
  for (let index = 0; index < polygon.length; index++) {
    const start = polygon[index]!;
    const end = polygon[(index + 1) % polygon.length]!;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length === 0) continue;
    const dx = (end.x - start.x) / length;
    const dy = (end.y - start.y) / length;
    const x = point.x - start.x;
    const y = point.y - start.y;
    const side = dx * y - dy * x;
    const along = dx * x + dy * y;
    const originSide = dx * (origin.y - start.y) - dy * (origin.x - start.x);
    if (![length, side, along, originSide].every(Number.isFinite)) {
      throw new RangeError('Hit-test distance arithmetic must remain finite.');
    }
    if (originSide !== 0) hasArea = true;
    if (side !== 0) {
      const sign = Math.sign(side);
      if (direction !== 0 && direction !== sign) inside = false;
      direction = sign;
    }
    const edgeDistance = along <= 0 ? Math.hypot(x, y)
      : along >= length ? Math.hypot(point.x - end.x, point.y - end.y)
        : Math.abs(side);
    distance = Math.min(distance, edgeDistance);
  }
  return !hasArea ? Infinity : inside ? 0 : distance;
}

/**
 * Returns the topmost painted annotation id, or null. Point and tolerance use
 * destination bitmap coordinates after outputToCanvas. Fully transparent paint
 * and regions with no visible area are ignored. Cropping happens before tolerance;
 * hidden nodes cannot be picked merely by increasing tolerance. Text uses its
 * measured line box, including spaces between glyphs. Uses no pixel readback
 * or controller state, and never mutates the document.
 */
export function hitTestAnnotation(
  document: ImageDocument,
  point: Point,
  options: AnnotationHitTestOptions = {},
): string | null {
  const plan = planImageTransform(document);
  const viewport = options.outputToCanvas ?? identityMatrix();
  const tolerance = options.tolerance ?? 0;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new RangeError('Hit-test point coordinates must be finite.');
  }
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new RangeError('Hit-test tolerance must be non-negative and finite.');
  }
  if (![viewport.a, viewport.b, viewport.c, viewport.d, viewport.e, viewport.f].every(Number.isFinite)) {
    throw new RangeError('Hit-test transforms must contain finite coefficients.');
  }
  const { x, y, width, height } = plan.sourceRect;
  const footprint = [
    { x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height },
  ].map((corner) => transformPoint(corner, plan.sourceToOutput));
  const paints = prepareAnnotationPaints(document.annotations ?? [], footprint).map((paint) => ({
    ...paint,
    polygons: paint.polygons.map((polygon) => polygon.map((vertex) => {
      const mapped = transformPoint(vertex, viewport);
      if (!Number.isFinite(mapped.x) || !Number.isFinite(mapped.y)) {
        throw new RangeError('Hit-test coordinates must remain finite after transformation.');
      }
      return mapped;
    })),
  }));
  // Detect collapsed viewports before roundoff in transformed vertices can turn
  // a line into a tiny apparent area. Column scaling avoids determinant overflow
  // or underflow for otherwise usable, very large or small viewport scales.
  const xScale = Math.max(Math.abs(viewport.a), Math.abs(viewport.b));
  const yScale = Math.max(Math.abs(viewport.c), Math.abs(viewport.d));
  if (xScale === 0 || yScale === 0 ||
    (viewport.a / xScale) * (viewport.d / yScale) === (viewport.b / xScale) * (viewport.c / yScale)) return null;
  for (let index = paints.length - 1; index >= 0; index--) {
    const paint = paints[index]!;
    if (paint.opacity === 0 || paint.color.a === 0) continue;
    if (paint.polygons.some((polygon) => distanceToPolygon(point, polygon) <= tolerance)) return paint.id;
  }
  return null;
}
