import { resolveLabels } from './labels.js';
import type { ImageEditorLabels } from './labels.js';

export interface ImageEditorExport {
  readonly blob: Blob;
  readonly filename: string;
}

/** Desktop layouts: `panel` puts the tools and their controls in one panel beside the image; `stage` puts
 * the tools in a column on the left and the active tool's controls in a strip under the image. */
export type ImageEditorLayout = 'panel' | 'stage';

/** One aspect-ratio choice in Crop: `free` keeps no ratio, `original` keeps the whole image's, and a
 * number keeps that width ÷ height, such as `1200 / 630`. */
export interface ImageEditorCropPreset {
  readonly label: string;
  readonly ratio: number | 'free' | 'original';
}

export interface ImageEditorOptions {
  /** Receives each completed PNG. The host owns saving or uploading the blob. */
  readonly onExport: (result: ImageEditorExport) => void | Promise<void>;
  /** The layout for containers 900px and wider; narrower containers use compact layouts. Defaults to `panel`.
   * Crop-only editors have one layout of their own and ignore it. */
  readonly layout?: ImageEditorLayout;
  /** Crop's aspect-ratio choices, in order. Each image opens on the first one. Defaults to Free, Original,
   * 1:1, 4:3, and 16:9. */
  readonly cropPresets?: readonly ImageEditorCropPreset[];
  /** Shows only Crop, with rotate, flip, Revert, undo/redo, and Done, for hosts that load the image themselves.
   * Defaults to `false`. */
  readonly cropOnly?: boolean;
  /** Replacements for any of the editor's English strings, by key. */
  readonly labels?: Partial<ImageEditorLabels>;
  /** Called when the user presses Close, for editors in a dialog. Giving it puts a Close button where Open
   * was and ignores dropped and pasted files, since the host loads the image. The host closes the dialog. */
  readonly onClose?: () => void;
}

export interface ImageEditor {
  /** Decodes a private bitmap. Overlapping loads keep only the latest request. */
  readonly loadImage: (source: Blob | HTMLCanvasElement, name?: string) => Promise<void>;
  /** Removes only this editor and releases its listeners and owned resources. */
  readonly destroy: () => void;
}

function cropPresetsFrom(presets: readonly ImageEditorCropPreset[] | undefined, t: ImageEditorLabels): readonly ImageEditorCropPreset[] {
  if (presets === undefined) {
    return [
      { label: t.free, ratio: 'free' }, { label: t.original, ratio: 'original' },
      { label: '1:1', ratio: 1 }, { label: '4:3', ratio: 4 / 3 }, { label: '16:9', ratio: 16 / 9 },
    ];
  }
  if (!Array.isArray(presets) || presets.length === 0) throw new TypeError('Crop presets must be a non-empty array.');
  return presets.map(preset => {
    const { label, ratio } = preset ?? {};
    if (typeof label !== 'string' || label === '') throw new TypeError('Each crop preset needs a label.');
    if (ratio !== 'free' && ratio !== 'original' && !(typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0)) {
      throw new TypeError('A crop preset ratio must be "free", "original", or a positive number.');
    }
    return Object.freeze({ label, ratio });
  });
}

/** Checks the host's options and fills in their defaults, before anything is mounted. */
export function resolveOptions(options: ImageEditorOptions) {
  if (typeof options?.onExport !== 'function') throw new TypeError('An export callback is required.');
  const onExport = options.onExport;
  const layout = options.layout ?? 'panel';
  if (layout !== 'panel' && layout !== 'stage') throw new TypeError('Layout must be "panel" or "stage".');
  const cropOnly = options.cropOnly ?? false;
  if (typeof cropOnly !== 'boolean') throw new TypeError('cropOnly must be a boolean.');
  const onClose = options.onClose;
  if (onClose !== undefined && typeof onClose !== 'function') throw new TypeError('onClose must be a function.');
  // Crop-only and dialog editors show the host's image, so they open no files of their own.
  const opensFiles = !cropOnly && onClose === undefined;
  const t = resolveLabels(options.labels);
  const presets = cropPresetsFrom(options.cropPresets, t);
  return { onExport, layout, cropOnly, onClose, opensFiles, t, presets };
}
