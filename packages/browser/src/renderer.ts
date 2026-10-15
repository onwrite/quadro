import {
  identityMatrix,
  multiplyMatrices,
  planImageTransform,
  transformPoint,
  translationMatrix,
} from '@image-editor/core';
import type {
  AffineMatrix, AnnotationColor, ImageDocument, ImageTransformPlan, Point, Rect,
} from '@image-editor/core';
import { prepareAnnotationPaints } from './annotations.js';

export type CanvasTarget = HTMLCanvasElement | OffscreenCanvas;

export interface CanvasRenderOptions {
  /** Maps output-image coordinates to destination bitmap pixels; defaults to identity. */
  readonly outputToCanvas?: AffineMatrix;
  readonly imageSmoothingEnabled?: boolean;
  readonly imageSmoothingQuality?: ImageSmoothingQuality;
}

/** Owns destination pixels and drawing state. The caller owns the original ImageBitmap. */
export interface CanvasRenderer {
  readonly render: (target: CanvasTarget, document: ImageDocument, options?: CanvasRenderOptions) => ImageTransformPlan;
  readonly exportPng: (document: ImageDocument) => Promise<Blob>;
  /** Releases cached source pixels. Idempotent; subsequent rendering/export throws. */
  readonly dispose: () => void;
}

function createCanvas(width: number, height: number): CanvasTarget {
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(width, height)
    : globalThis.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  if (canvas.width !== width || canvas.height !== height) {
    release(canvas);
    throw new RangeError('Canvas cannot represent the requested dimensions.');
  }
  return canvas;
}

function context2d(canvas: CanvasTarget): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  // Narrow before calling: older TypeScript versions widen the union's overloads.
  const context = 'convertToBlob' in canvas
    ? canvas.getContext('2d')
    : canvas.getContext('2d');
  if (context === null) {
    throw new Error('A Canvas 2D context is unavailable.');
  }
  return context;
}

function finiteMatrix(matrix: AffineMatrix): void {
  if (![matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].every(Number.isFinite)) {
    throw new RangeError('Canvas transforms must contain finite coefficients.');
  }
}

function finitePoints(points: readonly Point[], matrix: AffineMatrix): void {
  for (const point of points) {
    const mapped = transformPoint(point, matrix);
    if (!Number.isFinite(mapped.x) || !Number.isFinite(mapped.y)) {
      throw new RangeError('Canvas coordinates must remain finite after transformation.');
    }
  }
}

function corners(rect: Rect): readonly Point[] {
  const { x, y, width, height } = rect;
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
}

function colorStyle(color: AnnotationColor): string {
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`;
}

function release(canvas: CanvasTarget): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** @internal Presents an already-rendered worker frame with the same destination-state reset. */
export function presentFrame(target: CanvasTarget, image: ImageBitmap): void {
  const context = context2d(target);
  if (typeof context.reset === 'function') context.reset();
  else target.width = target.width;
  context.drawImage(image, 0, 0);
}

/**
 * Binds one decoded, immutable original image to its document source id. ImageBitmap
 * ownership remains with the caller. Keeps one isolated, adjusted crop canvas,
 * reused across viewport/geometry changes with the same source region and adjustments.
 */
export function createCanvasRenderer(sourceId: string, image: ImageBitmap): CanvasRenderer {
  if (typeof sourceId !== 'string' || sourceId.trim().length === 0) {
    throw new TypeError('Source id must be a non-empty string.');
  }
  if (image.width <= 0 || image.height <= 0) {
    throw new RangeError('Source bitmap must contain decoded pixels.');
  }
  let disposed = false;
  let cached: { rect: Rect; brightness: number; contrast: number; saturation: number; canvas: CanvasTarget } | null = null;

  function validate(document: ImageDocument): ImageTransformPlan {
    if (disposed) {
      throw new Error('Renderer has been disposed.');
    }
    const plan = planImageTransform(document);
    if (
      document.source.id !== sourceId || document.source.width !== image.width ||
      document.source.height !== image.height || image.width === 0 || image.height === 0
    ) {
      throw new RangeError('Document source must match the original bitmap id and dimensions.');
    }
    return plan;
  }

  function croppedImage(
    rect: Rect, brightness: number, contrast: number, saturation: number,
  ): { image: ImageBitmap | CanvasTarget; x: number; y: number } {
    if (
      brightness === 1 && contrast === 1 && saturation === 1 &&
      rect.x === 0 && rect.y === 0 && rect.width === image.width && rect.height === image.height
    ) {
      return { image, x: 0, y: 0 };
    }
    // Preserve original pixel alignment; fractional crop edges are clipped only at final draw.
    const region = {
      x: Math.floor(rect.x), y: Math.floor(rect.y),
      width: Math.max(1, Math.ceil(rect.x + rect.width) - Math.floor(rect.x)),
      height: Math.max(1, Math.ceil(rect.y + rect.height) - Math.floor(rect.y)),
    };
    if (
      cached !== null && cached.rect.x === region.x && cached.rect.y === region.y &&
      cached.rect.width === region.width && cached.rect.height === region.height &&
      cached.brightness === brightness && cached.contrast === contrast && cached.saturation === saturation
    ) {
      return { image: cached.canvas, x: region.x - 1, y: region.y - 1 };
    }
    const canvas = createCanvas(region.width + 2, region.height + 2);
    try {
      // Copy at natural scale before filtering: drawImage can sample outside a source rect.
      const context = context2d(canvas);
      context.drawImage(image, region.x, region.y, region.width, region.height, 1, 1, region.width, region.height);
      // Duplicate boundary texels from the original before adjustment. Reading the
      // immutable bitmap avoids taking repeated snapshots of this large canvas.
      const { width: w, height: h } = region;
      const right = region.x + w - 1;
      const bottom = region.y + h - 1;
      context.drawImage(image, region.x, region.y, w, 1, 1, 0, w, 1);
      context.drawImage(image, region.x, bottom, w, 1, 1, h + 1, w, 1);
      context.drawImage(image, region.x, region.y, 1, h, 0, 1, 1, h);
      context.drawImage(image, right, region.y, 1, h, w + 1, 1, 1, h);
      context.drawImage(image, region.x, region.y, 1, 1, 0, 0, 1, 1);
      context.drawImage(image, right, region.y, 1, 1, w + 1, 0, 1, 1);
      context.drawImage(image, region.x, bottom, 1, 1, 0, h + 1, 1, 1);
      context.drawImage(image, right, bottom, 1, 1, w + 1, h + 1, 1, 1);
      if (brightness !== 1 || contrast !== 1 || saturation !== 1) {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const { data } = pixels;
        // Precompute 256 rounded/clamped channel values instead of doing so per pixel.
        const channels = new Uint8ClampedArray(256);
        for (let value = 0; value < channels.length; value++) channels[value] = value * brightness;
        // Preserve each stage's 8-bit rounding/clamping while visiting image pixels only once.
        if (contrast !== 1) {
          for (let value = 0; value < channels.length; value++) channels[value] = 128 + (channels[value]! - 128) * contrast;
        }
        for (let offset = 0; offset < data.length; offset += 4) {
          const red = channels[data[offset]!]!;
          const green = channels[data[offset + 1]!]!;
          const blue = channels[data[offset + 2]!]!;
          if (saturation === 1) {
            data[offset] = red;
            data[offset + 1] = green;
            data[offset + 2] = blue;
          } else {
            const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
            data[offset] = gray + (red - gray) * saturation;
            data[offset + 1] = gray + (green - gray) * saturation;
            data[offset + 2] = gray + (blue - gray) * saturation;
          }
        }
        context.putImageData(pixels, 0, 0);
      }
    } catch (error) {
      release(canvas);
      throw error;
    }
    if (cached !== null) {
      release(cached.canvas);
    }
    cached = { rect: region, brightness, contrast, saturation, canvas };
    return { image: canvas, x: region.x - 1, y: region.y - 1 };
  }

  function render(
    target: CanvasTarget,
    document: ImageDocument,
    options: CanvasRenderOptions = {},
  ): ImageTransformPlan {
    const plan = validate(document);
    const viewport = options.outputToCanvas ?? identityMatrix();
    finiteMatrix(viewport);
    const sourceToCanvas = multiplyMatrices(viewport, plan.sourceToOutput);
    finiteMatrix(sourceToCanvas);
    finitePoints(corners(plan.sourceRect), sourceToCanvas);
    // Planning validates complete nodes. Legacy documents can omit the scene.
    const annotations = document.annotations ?? [];
    for (const annotation of annotations) {
      const matrix = multiplyMatrices(viewport, annotation.transform);
      finiteMatrix(matrix);
      finitePoints(annotation.type === 'rectangle' ? corners(annotation.rect) : [annotation.start, annotation.end], matrix);
    }
    const footprint = corners(plan.sourceRect).map((point) => transformPoint(point, plan.sourceToOutput));
    const paints = prepareAnnotationPaints(annotations, footprint);
    for (const paint of paints) {
      for (const polygon of paint.polygons) finitePoints(polygon, viewport);
    }
    const smoothing = options.imageSmoothingEnabled ?? true;
    const quality = options.imageSmoothingQuality ?? 'high';
    if (typeof smoothing !== 'boolean' || !['low', 'medium', 'high'].includes(quality)) {
      throw new TypeError('Invalid image smoothing settings.');
    }
    if (target.width <= 0 || target.height <= 0) {
      throw new RangeError('Destination canvas must have positive dimensions.');
    }
    const sampled = croppedImage(
      plan.sourceRect, document.adjustments?.brightness ?? 1,
      document.adjustments?.contrast ?? 1, document.adjustments?.saturation ?? 1,
    );
    const placement = multiplyMatrices(sourceToCanvas, translationMatrix(sampled.x, sampled.y));
    finiteMatrix(placement);
    const context = context2d(target);
    if (typeof context.reset === 'function') {
      context.reset();
    } else {
      target.width = target.width;
    }
    context.save();
    try {
      context.imageSmoothingEnabled = smoothing;
      context.imageSmoothingQuality = quality;
      context.setTransform(placement.a, placement.b, placement.c, placement.d, placement.e, placement.f);
      const x = plan.sourceRect.x - sampled.x;
      const y = plan.sourceRect.y - sampled.y;
      const { width, height } = plan.sourceRect;
      if ([x, y, width, height].some(value => !Number.isInteger(value))) {
        // Paint fractional bounds once as a path. WebKit expands fractional drawImage
        // source rectangles; a pattern with duplicated boundary texels retains coverage.
        const pattern = context.createPattern(sampled.image, 'repeat');
        if (pattern === null) throw new Error('A Canvas image pattern is unavailable.');
        context.fillStyle = pattern;
        context.fillRect(x, y, width, height);
      } else {
        context.drawImage(sampled.image, x, y, width, height, x, y, width, height);
      }
      context.setTransform(viewport.a, viewport.b, viewport.c, viewport.d, viewport.e, viewport.f);
      for (const paint of paints) {
        context.globalAlpha = paint.opacity;
        context.fillStyle = colorStyle(paint.color);
        context.beginPath();
        for (const polygon of paint.polygons) {
          if (polygon.length < 3) continue;
          context.moveTo(polygon[0]!.x, polygon[0]!.y);
          for (const point of polygon.slice(1)) context.lineTo(point.x, point.y);
          context.closePath();
        }
        context.fill('evenodd');
      }
    } finally {
      context.restore();
    }
    return plan;
  }

  return Object.freeze({
    render,
    async exportPng(document: ImageDocument): Promise<Blob> {
      const plan = validate(document);
      const canvas = createCanvas(plan.outputSize.width, plan.outputSize.height);
      try {
        render(canvas, document);
        if ('convertToBlob' in canvas) {
          return await canvas.convertToBlob({ type: 'image/png' });
        }
        return await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob === null) reject(new Error('Canvas PNG encoding failed.'));
            else resolve(blob);
          }, 'image/png');
        });
      } finally {
        release(canvas);
      }
    },
    dispose(): void {
      disposed = true;
      if (cached !== null) {
        release(cached.canvas);
        cached = null;
      }
    },
  });
}
