import { transformPoint } from '@image-editor/core';
import type { Annotation, AnnotationColor, Point, Rect } from '@image-editor/core';

interface AnnotationPaint {
  readonly polygons: readonly (readonly Point[])[];
  readonly color: AnnotationColor;
  readonly opacity: number;
}

function finitePoints(points: readonly Point[]): void {
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new RangeError('Annotation paint coordinates must remain finite.');
  }
}

function rectPoints(rect: Rect): readonly Point[] {
  const { x, y, width, height } = rect;
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
}

/** Clips a convex paint polygon to the convex, ordered image footprint. */
function clipPolygon(subject: readonly Point[], clip: readonly Point[]): readonly Point[] {
  const first = clip[0]!;
  const second = clip[1]!;
  const last = clip[clip.length - 1]!;
  const winding = Math.sign((second.x - first.x) * (last.y - first.y) - (second.y - first.y) * (last.x - first.x));
  if (winding === 0) return [];
  let polygon = [...subject];
  for (let index = 0; index < clip.length && polygon.length > 0; index++) {
    const start = clip[index]!;
    const end = clip[(index + 1) % clip.length]!;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length === 0) return [];
    const dx = (end.x - start.x) / length;
    const dy = (end.y - start.y) / length;
    function distance(point: Point): number {
      const value = winding * (dx * (point.y - start.y) - dy * (point.x - start.x));
      if (!Number.isFinite(value)) throw new RangeError('Annotation clipping arithmetic must remain finite.');
      return value;
    }
    const input = polygon;
    polygon = [];
    let previous = input[input.length - 1]!;
    let previousDistance = distance(previous);
    for (const current of input) {
      const currentDistance = distance(current);
      if ((previousDistance >= 0) !== (currentDistance >= 0)) {
        // Scale distances before subtraction to avoid overflow for opposite signs.
        const magnitude = Math.max(Math.abs(previousDistance), Math.abs(currentDistance));
        const from = previousDistance / magnitude;
        const to = currentDistance / magnitude;
        const t = from / (from - to);
        polygon.push({
          x: (1 - t) * previous.x + t * current.x,
          y: (1 - t) * previous.y + t * current.y,
        });
      }
      if (currentDistance >= 0) polygon.push(current);
      previous = current;
      previousDistance = currentDistance;
    }
    finitePoints(polygon);
  }
  return polygon;
}

/** Prepares fill/stroke regions in output space before destination pixels change. */
export function prepareAnnotationPaints(annotations: readonly Annotation[], footprint: readonly Point[]): readonly AnnotationPaint[] {
  const paints: AnnotationPaint[] = [];
  for (const annotation of annotations) {
    function polygon(points: readonly Point[]): readonly Point[] {
      finitePoints(points);
      const output = points.map((point) => transformPoint(point, annotation.transform));
      finitePoints(output);
      return clipPolygon(output, footprint);
    }
    function paint(polygons: readonly (readonly Point[])[], color: AnnotationColor): void {
      if (polygons[0]!.length >= 3) paints.push({ polygons, color, opacity: annotation.opacity });
    }
    if (annotation.type === 'rectangle') {
      const { rect, fill, stroke } = annotation;
      if (fill !== null) paint([polygon(rectPoints(rect))], fill);
      if (stroke !== null) {
        const half = stroke.width / 2;
        const outer = polygon(rectPoints({
          x: rect.x - half, y: rect.y - half,
          width: rect.width + stroke.width, height: rect.height + stroke.width,
        }));
        const inner = rect.width > stroke.width && rect.height > stroke.width
          ? polygon(rectPoints({
            x: rect.x + half, y: rect.y + half,
            width: rect.width - stroke.width, height: rect.height - stroke.width,
          })) : [];
        paint([outer, inner], stroke.color);
      }
    } else {
      const dx = annotation.end.x - annotation.start.x;
      const dy = annotation.end.y - annotation.start.y;
      const length = Math.hypot(dx, dy);
      if (!Number.isFinite(length) || length === 0) {
        throw new RangeError('Annotation stroke arithmetic must remain finite.');
      }
      const half = annotation.stroke.width / 2;
      const x = -dy / length * half;
      const y = dx / length * half;
      paint([polygon([
        { x: annotation.start.x + x, y: annotation.start.y + y },
        { x: annotation.end.x + x, y: annotation.end.y + y },
        { x: annotation.end.x - x, y: annotation.end.y - y },
        { x: annotation.start.x - x, y: annotation.start.y - y },
      ])], annotation.stroke.color);
    }
  }
  return paints;
}
