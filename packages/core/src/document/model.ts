import type { Rect, Size } from '../geometry/types.js';
import { copyAnnotations } from '../scene/annotation.js';
import type { Annotation } from '../scene/annotation.js';

/** Metadata for an original image; id refers to a resource managed outside the document. */
export interface ImageSource extends Size {
  readonly id: string;
}

/** Persistent geometry edits, applied in the order crop, flips, rotation, resize. */
export interface ImageGeometry {
  /** A positive-area rectangle inside the original source, in source coordinates. */
  readonly crop: Rect;
  /** Clockwise radians about the cropped image; output bounds are rebased to (0, 0). */
  readonly rotation: number;
  /** Mirror the cropped image horizontally before rotation. */
  readonly flipX: boolean;
  /** Mirror the cropped image vertically before rotation. */
  readonly flipY: boolean;
  /** Exact pixel dimensions after rotation, including any background, or null to preserve the natural scale. */
  readonly outputSize: Size | null;
}

/** Source pixel edits before geometry and annotations. Preserve alpha; round/clamp RGB only after all stages. */
export interface ImageAdjustments {
  /** Linear-light exposure in stops, before other adjustments. −2–2; 0 is unchanged. Positive values roll off highlights. */
  readonly exposure: number;
  /** Midtone lightness curve with black and white fixed. 0–2; 1 is unchanged, 0 is darkest. Preserves alpha. */
  readonly brightness: number;
  /** Midtone S-curve after brightness, with black and white fixed. 0–2; 1 is unchanged, 0 is softest. */
  readonly contrast: number;
  /** Adjusts Oklab chroma at fixed lightness/hue, with smooth sRGB headroom compression. 0–2; 0 is grayscale, 1 is unchanged. */
  readonly saturation: number;
}

/** The built-in filter looks, in display order. */
export const imageFilterNames = ['vivid', 'warm', 'cool', 'fade', 'film', 'mono', 'noir', 'dramatic'] as const;

/** One of the built-in filter looks. */
export type ImageFilterName = typeof imageFilterNames[number];

/** A preset colour look applied to source pixels before the adjustments. */
export interface ImageFilter {
  readonly name: ImageFilterName;
  /** How much of the look applies: 0–1, where 0 leaves the image unchanged and 1 is the full look. */
  readonly strength: number;
}

/** The built-in backgrounds, in display order. */
export const imageBackgroundNames = ['cobalt', 'aurora', 'violet', 'sunset', 'peach', 'mint', 'graphite', 'paper'] as const;

/** One of the built-in backgrounds. */
export type ImageBackgroundName = typeof imageBackgroundNames[number];

/** A background placed behind the edited image, with the image inset, rounded, and shadowed on it. */
export interface ImageBackground {
  readonly name: ImageBackgroundName;
  /** Space on every side, as a fraction of the image's shorter side before any resize. 0–0.5. */
  readonly padding: number;
  /** The image's corner radius, as a fraction of its shorter side. 0–0.5; 0 is square. */
  readonly cornerRadius: number;
  /** Strength of the image's shadow on the background. 0–1; 0 is none. */
  readonly shadow: number;
}

/** Serializable, immutable image state. It contains neither image resources nor viewport state. */
export interface ImageDocument {
  readonly source: ImageSource;
  readonly geometry: ImageGeometry;
  readonly adjustments: ImageAdjustments;
  /** The filter look applied before the adjustments, or null for none. */
  readonly filter: ImageFilter | null;
  /** The background behind the image, or null for none. It enlarges the output by its padding. */
  readonly background: ImageBackground | null;
  /** Back-to-front leaf nodes; their transforms map local geometry into output space. */
  readonly annotations: readonly Annotation[];
}

function assertPixelSize(size: Size, name: string): void {
  if (
    !Number.isSafeInteger(size.width) || size.width <= 0 ||
    !Number.isSafeInteger(size.height) || size.height <= 0
  ) {
    throw new RangeError(`${name} dimensions must be positive safe integers.`);
  }
}

/** @internal Validates snapshots. Legacy documents restore an empty scene and neutral adjustments. */
export function copyImageDocument(document: ImageDocument): ImageDocument {
  const { source, geometry } = document;
  if (typeof source.id !== 'string' || source.id.trim().length === 0) {
    throw new TypeError('Source id must be a non-empty string.');
  }
  assertPixelSize(source, 'Source');

  const { crop, rotation, flipX, flipY, outputSize } = geometry;
  if (
    !Number.isFinite(crop.x) || !Number.isFinite(crop.y) ||
    !Number.isFinite(crop.width) || !Number.isFinite(crop.height) ||
    crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0 ||
    crop.x >= source.width || crop.y >= source.height ||
    crop.x + crop.width > source.width || crop.y + crop.height > source.height
  ) {
    throw new RangeError('Crop must have positive finite dimensions and lie inside the source.');
  }
  if (!Number.isFinite(rotation)) {
    throw new RangeError('Rotation must be finite radians.');
  }
  if (typeof flipX !== 'boolean' || typeof flipY !== 'boolean') {
    throw new TypeError('Flip flags must be booleans.');
  }
  if (outputSize !== null) {
    assertPixelSize(outputSize, 'Output');
  }
  const brightness = document.adjustments === undefined ? 1 : document.adjustments.brightness;
  if (!Number.isFinite(brightness) || brightness < 0 || brightness > 2) {
    throw new RangeError('Brightness must be a finite factor between 0 and 2.');
  }
  // Brightness-only snapshots predate contrast. An explicitly invalid value still rejects.
  const contrast = document.adjustments === undefined || !('contrast' in document.adjustments)
    ? 1 : document.adjustments.contrast;
  if (!Number.isFinite(contrast) || contrast < 0 || contrast > 2) {
    throw new RangeError('Contrast must be a finite factor between 0 and 2.');
  }
  const saturation = document.adjustments === undefined || !('saturation' in document.adjustments)
    ? 1 : document.adjustments.saturation;
  if (!Number.isFinite(saturation) || saturation < 0 || saturation > 2) {
    throw new RangeError('Saturation must be a finite factor between 0 and 2.');
  }
  const exposure = document.adjustments === undefined || !('exposure' in document.adjustments)
    ? 0 : document.adjustments.exposure;
  if (!Number.isFinite(exposure) || exposure < -2 || exposure > 2) {
    throw new RangeError('Exposure must be finite stops between -2 and 2.');
  }
  // Snapshots from before filters existed have none.
  const filter = document.filter === undefined ? null : document.filter;
  if (filter !== null) {
    if (typeof filter !== 'object' || !(imageFilterNames as readonly unknown[]).includes(filter.name)) {
      throw new TypeError(`Filter name must be one of: ${imageFilterNames.join(', ')}.`);
    }
    if (!Number.isFinite(filter.strength) || filter.strength < 0 || filter.strength > 1) {
      throw new RangeError('Filter strength must be a finite value between 0 and 1.');
    }
  }
  // Snapshots from before backgrounds existed have none.
  const background = document.background === undefined ? null : document.background;
  if (background !== null) {
    if (typeof background !== 'object' || !(imageBackgroundNames as readonly unknown[]).includes(background.name)) {
      throw new TypeError(`Background name must be one of: ${imageBackgroundNames.join(', ')}.`);
    }
    for (const [label, value, max] of [
      ['padding', background.padding, 0.5], ['corner radius', background.cornerRadius, 0.5], ['shadow', background.shadow, 1],
    ] as const) {
      if (!Number.isFinite(value) || value < 0 || value > max) {
        throw new RangeError(`Background ${label} must be a finite value between 0 and ${max}.`);
      }
    }
  }

  return Object.freeze({
    source: Object.freeze({ id: source.id, width: source.width, height: source.height }),
    geometry: Object.freeze({
      crop: Object.freeze({ x: crop.x, y: crop.y, width: crop.width, height: crop.height }),
      rotation,
      flipX,
      flipY,
      outputSize: outputSize === null
        ? null
        : Object.freeze({ width: outputSize.width, height: outputSize.height }),
    }),
    adjustments: Object.freeze({ brightness, contrast, saturation, exposure }),
    filter: filter === null ? null : Object.freeze({ name: filter.name, strength: filter.strength }),
    background: background === null ? null : Object.freeze({
      name: background.name, padding: background.padding, cornerRadius: background.cornerRadius, shadow: background.shadow,
    }),
    annotations: copyAnnotations(document.annotations === undefined ? [] : document.annotations),
  });
}

/**
 * Creates a validated, deeply frozen snapshot. Geometry defaults to the full,
 * untransformed source. Copies input objects so later caller mutations are isolated.
 * Throws RangeError for invalid numeric values and TypeError for invalid id/flags.
 */
export function createImageDocument(
  source: ImageSource,
  geometry: Partial<ImageGeometry> = {},
  annotations: readonly Annotation[] = [],
): ImageDocument {
  return copyImageDocument({
    source,
    geometry: {
      crop: { x: 0, y: 0, width: source.width, height: source.height },
      rotation: 0,
      flipX: false,
      flipY: false,
      outputSize: null,
      ...geometry,
    },
    annotations,
    adjustments: { brightness: 1, contrast: 1, saturation: 1, exposure: 0 },
    filter: null,
    background: null,
  });
}

/** @internal Exact stored-value comparison shared by history and annotation remapping. */
export function sameGeometry(left: ImageGeometry, right: ImageGeometry): boolean {
  return (
    left.crop.x === right.crop.x && left.crop.y === right.crop.y &&
    left.crop.width === right.crop.width && left.crop.height === right.crop.height &&
    left.rotation === right.rotation && left.flipX === right.flipX && left.flipY === right.flipY &&
    (
      left.outputSize === null && right.outputSize === null ||
      left.outputSize !== null && right.outputSize !== null &&
      left.outputSize.width === right.outputSize.width && left.outputSize.height === right.outputSize.height
    )
  );
}
