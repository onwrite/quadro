import { invertMatrix, transformPoint } from '../geometry/matrix.js';
import type { AffineMatrix, Point, Rect } from '../geometry/types.js';

/** RGB channels are integers in [0, 255]; alpha is in [0, 1]. */
export interface AnnotationColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Width is positive and measured in annotation-local coordinates. */
export interface AnnotationStroke {
  readonly color: AnnotationColor;
  readonly width: number;
}

interface AnnotationBase {
  readonly id: string;
  /** Maps local geometry into output-image coordinates. Must have a finite inverse. */
  readonly transform: AffineMatrix;
  readonly opacity: number;
}

export interface RectangleAnnotation extends AnnotationBase {
  readonly type: 'rectangle';
  readonly rect: Rect;
  readonly fill: AnnotationColor | null;
  readonly stroke: AnnotationStroke | null;
}

export interface LineAnnotation extends AnnotationBase {
  readonly type: 'line';
  readonly start: Point;
  readonly end: Point;
  readonly stroke: AnnotationStroke;
}

/** Freehand stroke in local coordinates; rendered with round caps and joins. */
export interface PathAnnotation extends AnnotationBase {
  readonly type: 'path';
  /** One or more finite points. A single point renders a round dot of diameter stroke.width. */
  readonly points: readonly Point[];
  readonly stroke: AnnotationStroke;
}

/** Single-line text in the browser's built-in sans-serif font. */
export interface TextAnnotation extends AnnotationBase {
  readonly type: 'text';
  /** Empty text is allowed while editing; line breaks are not. */
  readonly text: string;
  /** Top-left of the line box in local coordinates (not the glyph baseline). */
  readonly position: Point;
  /** Positive size in local coordinates, transformed along with the text. */
  readonly fontSize: number;
  readonly fill: AnnotationColor;
}

/** Serializable leaf nodes. Document array order runs from back to front. */
export type Annotation = RectangleAnnotation | LineAnnotation | PathAnnotation | TextAnnotation;

function copyColor(color: AnnotationColor): AnnotationColor {
  if (
    ![color.r, color.g, color.b].every((value) => Number.isInteger(value) && value >= 0 && value <= 255) ||
    !Number.isFinite(color.a) || color.a < 0 || color.a > 1
  ) {
    throw new RangeError('Annotation colors require integer RGB channels in [0, 255] and alpha in [0, 1].');
  }
  return Object.freeze({ r: color.r, g: color.g, b: color.b, a: color.a });
}

function copyStroke(stroke: AnnotationStroke): AnnotationStroke {
  if (!Number.isFinite(stroke.width) || stroke.width <= 0) {
    throw new RangeError('Annotation stroke width must be positive and finite.');
  }
  return Object.freeze({ color: copyColor(stroke.color), width: stroke.width });
}

function copyPoint(point: Point): Point {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new RangeError('Annotation coordinates must be finite.');
  }
  return Object.freeze({ x: point.x, y: point.y });
}

function assertMappedPoint(point: Point, transform: AffineMatrix): void {
  const mapped = transformPoint(point, transform);
  if (!Number.isFinite(mapped.x) || !Number.isFinite(mapped.y)) {
    throw new RangeError('Transformed annotation coordinates must be finite.');
  }
}

/** @internal Validates and copies a complete leaf, including getter-backed inputs. */
function copyAnnotation(annotation: Annotation): Annotation {
  if (annotation.type !== 'rectangle' && annotation.type !== 'line' && annotation.type !== 'path' && annotation.type !== 'text') {
    throw new TypeError('Annotation type must be rectangle, line, path, or text.');
  }
  if (typeof annotation.id !== 'string' || annotation.id.trim().length === 0) {
    throw new TypeError('Annotation id must be a non-empty string.');
  }
  const { a, b, c, d, e, f } = annotation.transform;
  if (![a, b, c, d, e, f].every(Number.isFinite)) {
    throw new RangeError('Annotation transforms must contain finite coefficients.');
  }
  const transform = Object.freeze({ a, b, c, d, e, f });
  invertMatrix(transform);
  if (!Number.isFinite(annotation.opacity) || annotation.opacity < 0 || annotation.opacity > 1) {
    throw new RangeError('Annotation opacity must be in [0, 1].');
  }
  const base = { id: annotation.id, transform, opacity: annotation.opacity };
  if (annotation.type === 'text') {
    const text = annotation.text;
    const fontSize = annotation.fontSize;
    if (typeof text !== 'string' || /[\r\n\u2028\u2029]/u.test(text)) {
      throw new TypeError('Annotation text must be a single-line string.');
    }
    if (!Number.isFinite(fontSize) || fontSize <= 0) {
      throw new RangeError('Annotation font size must be positive and finite.');
    }
    const position = copyPoint(annotation.position);
    assertMappedPoint(position, transform);
    return Object.freeze({
      ...base,
      type: 'text',
      text,
      position,
      fontSize,
      fill: copyColor(annotation.fill),
    });
  }
  if (annotation.type === 'rectangle') {
    const { x, y, width, height } = annotation.rect;
    if (
      ![x, y, width, height, x + width, y + height].every(Number.isFinite) ||
      width <= 0 || height <= 0
    ) {
      throw new RangeError('Annotation rectangles must have positive finite dimensions and finite corners.');
    }
    for (const point of [{ x, y }, { x: x + width, y }, { x, y: y + height }, { x: x + width, y: y + height }]) {
      assertMappedPoint(point, transform);
    }
    const fill = annotation.fill === null ? null : copyColor(annotation.fill);
    const stroke = annotation.stroke === null ? null : copyStroke(annotation.stroke);
    if (fill === null && stroke === null) {
      throw new RangeError('Annotation rectangles require a fill or stroke.');
    }
    return Object.freeze({ ...base, type: 'rectangle', rect: Object.freeze({ x, y, width, height }), fill, stroke });
  }
  if (annotation.type === 'path') {
    if (!Array.isArray(annotation.points) || annotation.points.length === 0) {
      throw new RangeError('Annotation paths require at least one point.');
    }
    const points = annotation.points.map((point) => {
      const copied = copyPoint(point);
      assertMappedPoint(copied, transform);
      return copied;
    });
    return Object.freeze({ ...base, type: 'path', points: Object.freeze(points), stroke: copyStroke(annotation.stroke) });
  }
  const start = copyPoint(annotation.start);
  const end = copyPoint(annotation.end);
  if (start.x === end.x && start.y === end.y) {
    throw new RangeError('Annotation lines require distinct endpoints.');
  }
  assertMappedPoint(start, transform);
  assertMappedPoint(end, transform);
  return Object.freeze({ ...base, type: 'line', start, end, stroke: copyStroke(annotation.stroke) });
}

/** @internal Validated, deeply frozen painter order with unique ids. */
export function copyAnnotations(annotations: readonly Annotation[]): readonly Annotation[] {
  if (!Array.isArray(annotations)) throw new TypeError('Document annotations must be an array.');
  const ids = new Set<string>();
  const result: Annotation[] = [];
  for (const input of annotations) {
    const annotation = copyAnnotation(input);
    if (ids.has(annotation.id)) throw new RangeError('Annotation ids must be unique within a document.');
    ids.add(annotation.id);
    result.push(annotation);
  }
  return Object.freeze(result);
}

function sameColor(left: AnnotationColor | null, right: AnnotationColor | null): boolean {
  return left === null || right === null
    ? left === right
    : left.r === right.r && left.g === right.g && left.b === right.b && left.a === right.a;
}

function sameStroke(left: AnnotationStroke | null, right: AnnotationStroke | null): boolean {
  return left === null || right === null
    ? left === right
    : left.width === right.width && sameColor(left.color, right.color);
}

/** @internal Stored-value equality; includes painter order and all styling. */
export function sameAnnotations(left: readonly Annotation[], right: readonly Annotation[]): boolean {
  return left.length === right.length && left.every((annotation, index) => {
    const other = right[index]!;
    if (
      annotation.id !== other.id || annotation.type !== other.type || annotation.opacity !== other.opacity ||
      annotation.transform.a !== other.transform.a || annotation.transform.b !== other.transform.b ||
      annotation.transform.c !== other.transform.c || annotation.transform.d !== other.transform.d ||
      annotation.transform.e !== other.transform.e || annotation.transform.f !== other.transform.f
    ) return false;
    if (annotation.type === 'text' && other.type === 'text') {
      return annotation.text === other.text && annotation.fontSize === other.fontSize &&
        annotation.position.x === other.position.x && annotation.position.y === other.position.y &&
        sameColor(annotation.fill, other.fill);
    }
    if (annotation.type === 'rectangle' && other.type === 'rectangle') {
      return annotation.rect.x === other.rect.x && annotation.rect.y === other.rect.y &&
        annotation.rect.width === other.rect.width && annotation.rect.height === other.rect.height &&
        sameColor(annotation.fill, other.fill) && sameStroke(annotation.stroke, other.stroke);
    }
    if (annotation.type === 'path' && other.type === 'path') {
      return annotation.points.length === other.points.length &&
        sameStroke(annotation.stroke, other.stroke) &&
        annotation.points.every((point, pointIndex) => {
          const otherPoint = other.points[pointIndex]!;
          return point.x === otherPoint.x && point.y === otherPoint.y;
        });
    }
    return annotation.type === 'line' && other.type === 'line' &&
      annotation.start.x === other.start.x && annotation.start.y === other.start.y &&
      annotation.end.x === other.end.x && annotation.end.y === other.end.y &&
      sameStroke(annotation.stroke, other.stroke);
  });
}
