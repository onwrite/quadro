import { transformPoint } from '@onwrite/quadro-core';
import type { Annotation, AnnotationColor, PathAnnotation, Point, Rect, TextAnnotation } from '@onwrite/quadro-core';
import { textAnnotationBounds } from './text.js';

interface AnnotationPaint {
  readonly id: string;
  readonly polygons: readonly (readonly Point[])[];
  readonly color: AnnotationColor;
  readonly opacity: number;
  readonly text: TextAnnotation | null;
  readonly path: PathAnnotation | null;
  readonly clipText: boolean;
}

function finitePoints(points: readonly Point[]): void {
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new RangeError('Annotation paint coordinates must remain finite.');
  }
}

function boxPoints(left: number, top: number, right: number, bottom: number): readonly Point[] {
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

function rectPoints(rect: Rect): readonly Point[] {
  return boxPoints(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
}

/** 8-sided convex cap approximating a round stroke cap/join for footprint clipping and picking. */
function capPoints(center: Point, radius: number): readonly Point[] {
  const points: Point[] = [];
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return points;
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
    function paint(polygons: readonly (readonly Point[])[], color: AnnotationColor, clipText = false): void {
      const regions = polygons.filter((region) => region.length >= 3);
      if (regions.length > 0) {
        paints.push({
          id: annotation.id,
          polygons: regions,
          color,
          opacity: annotation.opacity,
          text: annotation.type === 'text' ? annotation : null,
          path: annotation.type === 'path' ? annotation : null,
          clipText,
        });
      }
    }
    if (annotation.type === 'rectangle') {
      const { rect, fill, stroke } = annotation;
      if (fill !== null) paint([polygon(rectPoints(rect))], fill);
      if (stroke !== null) {
        const half = stroke.width / 2;
        const outer = rectPoints({
          x: rect.x - half, y: rect.y - half,
          width: rect.width + stroke.width, height: rect.height + stroke.width,
        });
        // Disjoint convex strips describe the same miter outline as an outer
        // rectangle minus its hole. Clipping each strip also exposes only painted
        // boundaries to picking, even when the crop lies entirely inside the hole.
        let regions = [outer];
        if (rect.width > stroke.width && rect.height > stroke.width) {
          const inner = rectPoints({
            x: rect.x + half, y: rect.y + half,
            width: rect.width - stroke.width, height: rect.height - stroke.width,
          });
          const topLeft = outer[0]!;
          const bottomRight = outer[2]!;
          const innerTopLeft = inner[0]!;
          const innerBottomRight = inner[2]!;
          // Reuse exact boundary coordinates to avoid gaps from recomputing
          // strip widths at large local origins.
          regions = [
            boxPoints(topLeft.x, topLeft.y, bottomRight.x, innerTopLeft.y),
            boxPoints(topLeft.x, innerBottomRight.y, bottomRight.x, bottomRight.y),
            boxPoints(topLeft.x, innerTopLeft.y, innerTopLeft.x, innerBottomRight.y),
            boxPoints(innerBottomRight.x, innerTopLeft.y, bottomRight.x, innerBottomRight.y),
          ];
        }
        paint(regions.map(polygon), stroke.color);
      }
    } else if (annotation.type === 'text') {
      // Text picking uses its line box, including whitespace between glyphs.
      // Empty/whitespace-only drafts have no visible paint or hit region.
      if (annotation.text.trim().length === 0) continue;

      const bounds = textAnnotationBounds(annotation);
      const region = polygon(rectPoints(bounds));
      // Pad by one font size so antialiased glyph edges near the crop use the
      // clipped raster layer. Picking still uses the actual line-box bounds.
      const margin = annotation.fontSize;
      const paddedBounds = {
        x: bounds.x - margin,
        y: bounds.y - margin,
        width: bounds.width + margin * 2,
        height: bounds.height + margin * 2,
      };
      const paddedCorners = rectPoints(paddedBounds).map(point => transformPoint(point, annotation.transform));
      finitePoints(paddedCorners);
      const clippedCorners = clipPolygon(paddedCorners, footprint);
      const clipText = clippedCorners.length !== paddedCorners.length || clippedCorners.some((point, index) => {
        const original = paddedCorners[index]!;
        return point.x !== original.x || point.y !== original.y;
      });
      paint([region], annotation.fill, clipText);
    } else if (annotation.type === 'path') {
      const half = annotation.stroke.width / 2;
      const regions: (readonly Point[])[] = [];
      const points = annotation.points;
      regions.push(polygon(capPoints(points[0]!, half)));
      for (let index = 1; index < points.length; index++) {
        const start = points[index - 1]!;
        const end = points[index]!;
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const length = Math.hypot(dx, dy);
        if (!Number.isFinite(length)) {
          throw new RangeError('Annotation stroke arithmetic must remain finite.');
        }
        if (length > 0) {
          const x = -dy / length * half;
          const y = dx / length * half;
          regions.push(polygon([
            { x: start.x + x, y: start.y + y },
            { x: end.x + x, y: end.y + y },
            { x: end.x - x, y: end.y - y },
            { x: start.x - x, y: start.y - y },
          ]));
          regions.push(polygon(capPoints(end, half)));
        }
      }
      paint(regions, annotation.stroke.color);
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
