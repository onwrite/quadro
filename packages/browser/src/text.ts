import type { Rect, TextAnnotation } from '@onwrite/quadro-core';

type TextContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
let measurementContext: TextContext | undefined;

function getMeasurementContext(): TextContext {
  if (measurementContext) return measurementContext;

  const canvas = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(1, 1)
    : document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  // Narrow the canvas before calling its overloaded getContext method.
  const context = 'convertToBlob' in canvas ? canvas.getContext('2d') : canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D text measurement is unavailable.');
  measurementContext = context;
  return context;
}

/** @internal Keep measurement, main-thread paint, and worker paint identical. */
export function setAnnotationFont(context: TextContext, fontSize: number): void {
  const font = `${fontSize}px sans-serif`;
  context.font = '10px sans-serif';
  context.font = font;
  const resolved = context.font;
  // An ignored assignment preserves the previous font. Two distinct defaults
  // detect that without rejecting valid sizes rounded by a browser's font API.
  context.font = '20px sans-serif';
  context.font = font;
  if (context.font !== resolved) {
    throw new RangeError('Canvas cannot represent the annotation font size.');
  }
  context.textAlign = 'left';
  context.textBaseline = 'top';
  context.direction = 'ltr';
}

/**
 * Local bounds relative to a text line's top-left origin, in the built-in
 * sans-serif font. Includes the advance, font-size line box, and glyph overhang.
 * Requires Canvas 2D; font metrics can vary between operating systems.
 */
export function measureAnnotationText(text: string, fontSize: number): Rect {
  if (typeof text !== 'string' || /[\r\n\u2028\u2029]/u.test(text)) {
    throw new TypeError('Annotation text must be a single-line string.');
  }
  // Crop clipping also needs space for a font-size margin around the line box.
  if (!Number.isFinite(fontSize * 2) || fontSize <= 0) {
    throw new RangeError('Annotation font size must be positive and allow finite layout bounds.');
  }
  const context = getMeasurementContext();
  setAnnotationFont(context, fontSize);
  const metrics = context.measureText(text);
  const x = Math.min(0, -metrics.actualBoundingBoxLeft);
  const y = Math.min(0, -metrics.actualBoundingBoxAscent);
  const right = Math.max(metrics.width, metrics.actualBoundingBoxRight);
  const bottom = Math.max(fontSize, metrics.actualBoundingBoxDescent);
  const bounds = { x, y, width: right - x, height: bottom - y };
  if (!Object.values(bounds).every(Number.isFinite)) {
    throw new RangeError('Annotation text bounds must remain finite.');
  }
  return bounds;
}

/** @internal Bounds in annotation-local coordinates, including its position. */
export function textAnnotationBounds(annotation: TextAnnotation): Rect {
  const bounds = measureAnnotationText(annotation.text, annotation.fontSize);
  return {
    ...bounds,
    x: bounds.x + annotation.position.x,
    y: bounds.y + annotation.position.y,
  };
}
