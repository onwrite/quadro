import {
  identityMatrix,
  multiplyMatrices,
  planImageTransform,
  translationMatrix,
} from '@image-editor/core';
import type { AffineMatrix, ImageDocument, ImageTransformPlan, Rect } from '@image-editor/core';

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
  /** Releases the cached crop. Idempotent; subsequent rendering/export throws. */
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

function release(canvas: CanvasTarget): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Binds one decoded, immutable original image to its document source id. ImageBitmap
 * ownership remains with the caller. Keeps at most one isolated crop canvas, reused
 * across viewport, rotation, flip, and output-size changes with the same crop.
 */
export function createCanvasRenderer(sourceId: string, image: ImageBitmap): CanvasRenderer {
  if (typeof sourceId !== 'string' || sourceId.trim().length === 0) {
    throw new TypeError('Source id must be a non-empty string.');
  }
  if (image.width <= 0 || image.height <= 0) {
    throw new RangeError('Source bitmap must contain decoded pixels.');
  }
  let disposed = false;
  let cached: { rect: Rect; canvas: CanvasTarget } | null = null;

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

  function croppedImage(rect: Rect): { image: ImageBitmap | CanvasTarget; x: number; y: number } {
    if (rect.x === 0 && rect.y === 0 && rect.width === image.width && rect.height === image.height) {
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
      cached.rect.width === region.width && cached.rect.height === region.height
    ) {
      return { image: cached.canvas, x: region.x, y: region.y };
    }
    const canvas = createCanvas(region.width, region.height);
    try {
      // Copy at natural scale before filtering: drawImage can sample outside a source rect.
      context2d(canvas).drawImage(image, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
    } catch (error) {
      release(canvas);
      throw error;
    }
    if (cached !== null) {
      release(cached.canvas);
    }
    cached = { rect: region, canvas };
    return { image: canvas, x: region.x, y: region.y };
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
    const smoothing = options.imageSmoothingEnabled ?? true;
    const quality = options.imageSmoothingQuality ?? 'high';
    if (typeof smoothing !== 'boolean' || !['low', 'medium', 'high'].includes(quality)) {
      throw new TypeError('Invalid image smoothing settings.');
    }
    if (target.width <= 0 || target.height <= 0) {
      throw new RangeError('Destination canvas must have positive dimensions.');
    }
    const sampled = croppedImage(plan.sourceRect);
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
      // Let the image rectangle provide crop coverage. Path clips can multiply
      // fractional alpha and differ between HTML and Offscreen canvas backends.
      context.drawImage(sampled.image, x, y, width, height, x, y, width, height);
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
