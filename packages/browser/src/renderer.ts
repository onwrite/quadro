import {
  identityMatrix,
  invertMatrix,
  multiplyMatrices,
  planImageTransform,
  transformPoint,
} from '@onwrite/quadro-core';
import type {
  AffineMatrix, AnnotationColor, ImageAdjustments, ImageBackground, ImageDocument, ImageFilter, ImageTransformPlan, PathAnnotation, Point, Rect, TextAnnotation,
} from '@onwrite/quadro-core';
import { prepareAnnotationPaints } from './annotations.js';
import { setAnnotationFont, textAnnotationBounds } from './text.js';
import { applyAdjustments, neutralEdits } from './adjustments.js';
import { createGpuAdjustments } from './gpu-adjustments.js';
import { fillBackground } from './backgrounds.js';

export type CanvasTarget = HTMLCanvasElement | OffscreenCanvas;
type CanvasContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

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

function context2d(canvas: CanvasTarget, settings?: CanvasRenderingContext2DSettings): CanvasContext {
  // Narrow before calling: older TypeScript versions widen the union's overloads.
  const context = 'convertToBlob' in canvas
    ? canvas.getContext('2d', settings)
    : canvas.getContext('2d', settings);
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

function drawPathAnnotation(
  context: CanvasContext,
  annotation: PathAnnotation,
  viewport: AffineMatrix,
  footprint: readonly Point[],
): void {
  if (annotation.opacity === 0 || annotation.stroke.color.a === 0) return;
  context.save();
  try {
    context.setTransform(viewport.a, viewport.b, viewport.c, viewport.d, viewport.e, viewport.f);
    context.beginPath();
    context.moveTo(footprint[0]!.x, footprint[0]!.y);
    for (const corner of footprint.slice(1)) context.lineTo(corner.x, corner.y);
    context.closePath();
    context.clip();
    const matrix = multiplyMatrices(viewport, annotation.transform);
    context.setTransform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    context.globalAlpha = annotation.opacity;
    const points = annotation.points;
    const first = points[0]!;
    const hasLength = points.some((point) => point.x !== first.x || point.y !== first.y);
    if (!hasLength) {
      context.fillStyle = colorStyle(annotation.stroke.color);
      context.beginPath();
      context.arc(first.x, first.y, annotation.stroke.width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.strokeStyle = colorStyle(annotation.stroke.color);
      context.lineWidth = annotation.stroke.width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(first.x, first.y);
      if (points.length === 2) {
        context.lineTo(points[1]!.x, points[1]!.y);
      } else {
        for (let index = 1; index < points.length - 1; index++) {
          const current = points[index]!;
          const next = points[index + 1]!;
          context.quadraticCurveTo(current.x, current.y, (current.x + next.x) / 2, (current.y + next.y) / 2);
        }
        const last = points[points.length - 1]!;
        context.lineTo(last.x, last.y);
      }
      context.stroke();
    }
  } finally {
    context.restore();
  }
}

function drawTextAnnotation(
  context: CanvasContext,
  annotation: TextAnnotation,
  outputToCanvas: AffineMatrix,
  footprint: readonly Point[],
  clipToImage: boolean,
): void {
  const layer = clipToImage ? createCanvas(context.canvas.width, context.canvas.height) : null;
  context.save();
  try {
    // GPU clips round edges differently from PNG's Offscreen backend. A
    // CPU-backed layer keeps cropped text consistent at destination resolution.
    const textContext = layer ? context2d(layer, { willReadFrequently: true }) : context;
    if (layer) {
      const { a, b, c, d, e, f } = outputToCanvas;
      textContext.setTransform(a, b, c, d, e, f);
      textContext.beginPath();
      textContext.moveTo(footprint[0]!.x, footprint[0]!.y);
      for (const point of footprint.slice(1)) textContext.lineTo(point.x, point.y);
      textContext.closePath();
      textContext.clip();
    }

    const { a, b, c, d, e, f } = multiplyMatrices(outputToCanvas, annotation.transform);
    textContext.setTransform(a, b, c, d, e, f);
    textContext.globalAlpha = annotation.opacity;
    textContext.fillStyle = colorStyle(annotation.fill);
    setAnnotationFont(textContext, annotation.fontSize);
    textContext.fillText(annotation.text, annotation.position.x, annotation.position.y);

    if (layer) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.drawImage(layer, 0, 0);
    }
  } finally {
    context.restore();
    if (layer) release(layer);
  }
}

/** Traces a rectangle with rounded corners; transforms on the context shape the corners too. */
function traceRoundedRect(context: CanvasContext, { x, y, width, height }: Rect, radius: number): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/** Composites a drawn image layer, rounded and shadowed, over a background covering the whole output. */
function placeOnBackground(
  target: CanvasTarget, layer: CanvasTarget, background: ImageBackground,
  plan: ImageTransformPlan, viewport: AffineMatrix, sourceToCanvas: AffineMatrix,
): void {
  const { sourceRect, outputSize } = plan;
  const shorterSide = Math.min(sourceRect.width, sourceRect.height);
  const radius = background.cornerRadius * shorterSide;
  if (radius > 0) {
    // Rounding the finished layer also rounds annotations that reach the image's corners.
    const mask = context2d(layer);
    const { a, b, c, d, e, f } = sourceToCanvas;
    mask.setTransform(a, b, c, d, e, f);
    mask.globalCompositeOperation = 'destination-in';
    mask.fillStyle = 'white';
    traceRoundedRect(mask, sourceRect, radius);
    mask.fill();
  }
  const context = context2d(target);
  if (typeof context.reset === 'function') context.reset();
  else target.width = target.width;
  context.save();
  try {
    const { a, b, c, d, e, f } = multiplyMatrices(viewport, { a: outputSize.width, b: 0, c: 0, d: outputSize.height, e: 0, f: 0 });
    context.setTransform(a, b, c, d, e, f);
    fillBackground(context, background.name);
    context.setTransform(1, 0, 0, 1, 0, 0);
    // Shadows ignore transforms, so size them in canvas pixels. Drawing atop the background keeps
    // the shadow inside the output.
    context.globalCompositeOperation = 'source-atop';
    if (background.shadow > 0) {
      const size = shorterSide * Math.sqrt(Math.abs(sourceToCanvas.a * sourceToCanvas.d - sourceToCanvas.b * sourceToCanvas.c));
      context.shadowColor = `rgba(0, 0, 0, ${background.shadow * 0.7})`;
      context.shadowBlur = size * 0.09;
      context.shadowOffsetY = size * 0.025;
    }
    context.drawImage(layer, 0, 0);
  } finally {
    context.restore();
  }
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
  return createRenderer(sourceId, image, false);
}

/** @internal Caches visible pixels at destination resolution during adjustment gestures. */
export function createInteractiveRenderer(sourceId: string, image: ImageBitmap): CanvasRenderer {
  return createRenderer(sourceId, image, true);
}

const neutralAdjustments: ImageAdjustments = { brightness: 1, contrast: 1, saturation: 1, exposure: 0 };

/** A document's pixel edits, with older snapshots' missing values restored to neutral. */
function pixelEdits(document: ImageDocument): { adjustments: ImageAdjustments; filter: ImageFilter | null } {
  const { brightness = 1, contrast = 1, saturation = 1, exposure = 0 } = document.adjustments ?? {};
  return { adjustments: { brightness, contrast, saturation, exposure }, filter: document.filter ?? null };
}

/** Identifies pixel edits for cache reuse. */
function editsKey(adjustments: ImageAdjustments, filter: ImageFilter | null): string {
  const { brightness, contrast, saturation, exposure } = adjustments;
  return `${brightness},${contrast},${saturation},${exposure},${filter?.name ?? ''},${filter?.strength ?? 0}`;
}

function createRenderer(sourceId: string, image: ImageBitmap, preview: boolean): CanvasRenderer {
  if (typeof sourceId !== 'string' || sourceId.trim().length === 0) {
    throw new TypeError('Source id must be a non-empty string.');
  }
  if (image.width <= 0 || image.height <= 0) {
    throw new RangeError('Source bitmap must contain decoded pixels.');
  }
  let disposed = false;
  let gpuDisabled = false;
  let cached: { rect: Rect; edits: string; canvas: CanvasTarget } | null = null;
  let interactive: {
    rect: Rect; matrix: AffineMatrix; canvas: CanvasTarget;
    original: ImageData; working: ImageData | null; gpu: ReturnType<typeof createGpuAdjustments>;
    edits: string; smoothing: boolean; quality: ImageSmoothingQuality;
  } | null = null;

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
    rect: Rect, adjustments: ImageAdjustments, filter: ImageFilter | null,
  ): { image: ImageBitmap | CanvasTarget; x: number; y: number } {
    if (
      neutralEdits(adjustments, filter) &&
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
      cached.edits === editsKey(adjustments, filter)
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
      if (!neutralEdits(adjustments, filter)) {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        // The copy starts one texel above and left of the region, at those source coordinates.
        applyAdjustments(pixels.data, adjustments, filter, pixels.width,
          { a: 1, b: 0, c: 0, d: 1, e: region.x - 1, f: region.y - 1 });
        context.putImageData(pixels, 0, 0);
      }
    } catch (error) {
      release(canvas);
      throw error;
    }
    if (cached !== null) {
      release(cached.canvas);
    }
    cached = { rect: region, edits: editsKey(adjustments, filter), canvas };
    return { image: canvas, x: region.x - 1, y: region.y - 1 };
  }

  function interactiveImage(
    target: CanvasTarget, document: ImageDocument, matrix: AffineMatrix, viewport: AffineMatrix,
    smoothing: boolean, quality: ImageSmoothingQuality,
  ): CanvasTarget {
    const rect = planImageTransform(document).sourceRect;
    if (!interactive || interactive.canvas.width !== target.width || interactive.canvas.height !== target.height ||
      interactive.rect.x !== rect.x || interactive.rect.y !== rect.y ||
      interactive.rect.width !== rect.width || interactive.rect.height !== rect.height ||
      (['a', 'b', 'c', 'd', 'e', 'f'] as const).some(key => interactive!.matrix[key] !== matrix[key]) ||
      interactive.smoothing !== smoothing || interactive.quality !== quality) {
      const canvas = createCanvas(target.width, target.height);
      try {
        // Rasterize the original once at the actual destination density. Sampling
        // only visible pixels keeps zoomed previews bounded without stretching a
        // small proxy over fine detail. Annotations are composited afterward.
        renderImage(canvas, { ...document, adjustments: neutralAdjustments, filter: null, annotations: [] }, {
          outputToCanvas: viewport, imageSmoothingEnabled: smoothing, imageSmoothingQuality: quality,
        }, false);
        const context = context2d(canvas);
        const original = context.getImageData(0, 0, canvas.width, canvas.height);
        let gpu: ReturnType<typeof createGpuAdjustments> = null;
        // Small buffers are already cheap on CPU. Full-density canvases are where
        // profiling shows the color loop exceeds an interactive frame budget.
        if (!gpuDisabled && canvas.width * canvas.height >= 256 * 1024) {
          try { gpu = createGpuAdjustments(original, invertMatrix(matrix)); } catch { /* Keep the CPU path available. */ }
          if (!gpu) gpuDisabled = true;
        }
        if (interactive) { interactive.gpu?.dispose(); release(interactive.canvas); }
        interactive = { rect, matrix: { ...matrix }, canvas, original, working: null, gpu, smoothing, quality,
          edits: '' };
      } catch (error) {
        release(canvas);
        throw error;
      } finally {
        // Crop isolation is needed only to build the visible, unadjusted cache.
        if (cached) { release(cached.canvas); cached = null; }
      }
    }
    const { adjustments, filter } = pixelEdits(document);
    const edits = editsKey(adjustments, filter);
    if (interactive.gpu && !interactive.gpu.render(adjustments, filter)) {
      interactive.gpu.dispose(); interactive.gpu = null; gpuDisabled = true;
    }
    if (!interactive.gpu && (!interactive.working || interactive.edits !== edits)) {
      interactive.working ??= context2d(interactive.canvas).createImageData(interactive.canvas.width, interactive.canvas.height);
      interactive.working.data.set(interactive.original.data);
      applyAdjustments(interactive.working.data, adjustments, filter, interactive.working.width,
        invertMatrix(interactive.matrix));
      const context = context2d(interactive.canvas);
      // WebKit can resolve an earlier drawImage from this canvas lazily, and putImageData alone
      // then changes what that draw shows; a drawing call first makes it keep the old pixels.
      // Filter thumbnails draw this canvas once per look, so each would show the next look.
      context.clearRect(0, 0, interactive.canvas.width, interactive.canvas.height);
      context.putImageData(interactive.working, 0, 0);
      interactive.edits = edits;
    }
    return interactive.gpu?.canvas ?? interactive.canvas;
  }

  function render(
    target: CanvasTarget,
    document: ImageDocument,
    options: CanvasRenderOptions = {},
    interactivePreview = preview,
  ): ImageTransformPlan {
    const background = document.background ?? null;
    if (background === null) return renderImage(target, document, options, interactivePreview);
    if (target.width <= 0 || target.height <= 0) {
      throw new RangeError('Destination canvas must have positive dimensions.');
    }
    const layer = createCanvas(target.width, target.height);
    try {
      const plan = renderImage(layer, document, options, interactivePreview);
      const viewport = options.outputToCanvas ?? identityMatrix();
      placeOnBackground(target, layer, background, plan, viewport, multiplyMatrices(viewport, plan.sourceToOutput));
      return plan;
    } finally {
      release(layer);
    }
  }

  /** Draws the edited image and its annotations where the output places them, without any background. */
  function renderImage(
    target: CanvasTarget,
    document: ImageDocument,
    options: CanvasRenderOptions,
    interactivePreview: boolean,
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
      switch (annotation.type) {
        case 'rectangle':
          finitePoints(corners(annotation.rect), matrix);
          break;
        case 'line':
          finitePoints([annotation.start, annotation.end], matrix);
          break;
        case 'path':
          finitePoints(annotation.points, matrix);
          break;
        case 'text':
          finitePoints(corners(textAnnotationBounds(annotation)), matrix);
          break;
      }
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
    const edits = pixelEdits(document);
    const sampled = interactivePreview
      ? { image: interactiveImage(target, document, sourceToCanvas, viewport, smoothing, quality), x: 0, y: 0 }
      : croppedImage(plan.sourceRect, edits.adjustments, edits.filter);
    const placement = interactivePreview ? identityMatrix()
      : multiplyMatrices(sourceToCanvas, { a: 1, b: 0, c: 0, d: 1, e: sampled.x, f: sampled.y });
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
      const x = interactivePreview ? 0 : plan.sourceRect.x - sampled.x;
      const y = interactivePreview ? 0 : plan.sourceRect.y - sampled.y;
      const width = interactivePreview ? target.width : plan.sourceRect.width;
      const height = interactivePreview ? target.height : plan.sourceRect.height;
      if ([x, y, width, height].some(value => !Number.isInteger(value))) {
        // Native GPU rectangle AA and clip rounding disagree on subpixel crops.
        // Rasterize coverage on a CPU-backed canvas, then apply it once to a
        // full-destination pattern fill. Color sampling stays on the image path.
        const pattern = context.createPattern(sampled.image, 'repeat');
        if (pattern === null) throw new Error('A Canvas image pattern is unavailable.');
        pattern.setTransform(placement);
        const mask = createCanvas(target.width, target.height);
        context.save();
        try {
          const coverage = context2d(mask, { willReadFrequently: true });
          coverage.setTransform(placement.a, placement.b, placement.c, placement.d, placement.e, placement.f);
          coverage.fillStyle = 'white';
          coverage.fillRect(x, y, width, height);
          context.setTransform(1, 0, 0, 1, 0, 0);
          context.fillStyle = pattern;
          context.fillRect(0, 0, target.width, target.height);
          context.globalCompositeOperation = 'destination-in';
          context.drawImage(mask, 0, 0);
        } finally {
          context.restore();
          release(mask);
        }
      } else {
        context.drawImage(sampled.image, x, y, width, height, x, y, width, height);
      }
      context.setTransform(viewport.a, viewport.b, viewport.c, viewport.d, viewport.e, viewport.f);
      const drawnPaths = new Set<string>();
      for (const paint of paints) {
        if (paint.text) {
          drawTextAnnotation(context, paint.text, viewport, footprint, paint.clipText);
          continue;
        }
        if (paint.path) {
          if (!drawnPaths.has(paint.id)) {
            drawnPaths.add(paint.id);
            drawPathAnnotation(context, paint.path, viewport, footprint);
          }
          continue;
        }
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
        render(canvas, document, {}, false);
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
      if (interactive) {
        interactive.gpu?.dispose();
        release(interactive.canvas);
        interactive = null;
      }
    },
  });
}
