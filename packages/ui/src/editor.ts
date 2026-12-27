import { createImageDocument, identityMatrix, planImageTransform, updateImageGeometry } from '@onwrite/quadro-core';
import type { AffineMatrix, Annotation, ImageBackground, ImageDocument, ImageFilterName, Rect, Size } from '@onwrite/quadro-core';
import { bindAnnotationPointerEvents, createCanvasRenderer, createEditorController, measureAnnotationText, renderBackgroundThumbnail } from '@onwrite/quadro-browser';
import type { AnnotationPointerBinding, CanvasRenderer, EditorController } from '@onwrite/quadro-browser';
import { createSelectionOverlay, positionSelectionDelete } from './selection.js';
import { bindAnnotationHandles } from './handles.js';
import { bindShapeDrawing } from './drawing.js';
import { createCropOverlay, fitAspect, uncroppedDocument } from './crop.js';
import { bindOutputSize } from './output-size.js';
import { bindAnnotationControls } from './annotation-controls.js';
import { bindInlineText } from './inline-text.js';
import { backgroundLabels, lookLabels, view } from './view.js';
import { styles } from './style.js';
import { format, resolveLabels } from './labels.js';
import type { ImageEditorLabels } from './labels.js';
import { handleKey, keyHandled } from './keys.js';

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

interface Session {
  editor: EditorController;
  bitmap: ImageBitmap;
  name: string;
  compareRenderer: CanvasRenderer | null;
  overflowRenderer: CanvasRenderer | null;
  pointers: AnnotationPointerBinding | null;
  handles: ReturnType<typeof bindAnnotationHandles> | null;
  drawing: ReturnType<typeof bindShapeDrawing> | null;
  annotationControls: ReturnType<typeof bindAnnotationControls> | null;
  inlineText: ReturnType<typeof bindInlineText> | null;
  unsubscribe: () => void;
  exports: number;
  retired: boolean;
}

const annotationLabels: Record<Annotation['type'], keyof ImageEditorLabels> = {
  rectangle: 'rectangle',
  line: 'line',
  path: 'drawing',
  text: 'text',
};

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

/** Mounts an isolated UI; the browser SDK owns documents, history, and rendering. */
export function mountEditor(container: HTMLElement, options: ImageEditorOptions): ImageEditor {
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
  const host = container.ownerDocument.createElement('div');
  host.setAttribute('data-image-editor', '');
  host.setAttribute('data-layout', layout);
  host.toggleAttribute('data-crop-only', cropOnly);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${styles}</style>${view(t, presets)}`;
  container.append(host);
  function element<T extends Element = HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (found === null) throw new Error(`Missing editor element: ${selector}`);
    return found;
  }
  const workbench = element<HTMLElement>('.workbench');
  const file = element<HTMLInputElement>('[data-file]');
  const canvas = element<HTMLCanvasElement>('[data-preview]');
  const overflowCanvas = element<HTMLCanvasElement>('[data-overflow-preview]');
  const selection = element<SVGSVGElement>('[data-selection]');
  const updateSelection = createSelectionOverlay(selection);
  const stage = element<HTMLElement>('[data-stage]');
  const zoom = element<HTMLSelectElement>('[data-zoom]');
  const undo = element<HTMLButtonElement>('[data-undo]');
  const redo = element<HTMLButtonElement>('[data-redo]');
  const revert = element<HTMLButtonElement>('[data-revert]');
  const compareButton = element<HTMLButtonElement>('[data-compare]');
  const compareBadge = element<HTMLElement>('[data-compare-badge]');
  const resizeBadge = element<HTMLElement>('[data-resize-badge]');
  const dropOverlay = element<HTMLElement>('[data-drop-overlay]');
  const marker = element<HTMLButtonElement>('[data-marker]');
  const rectangle = element<HTMLButtonElement>('[data-rectangle]');
  const line = element<HTMLButtonElement>('[data-line]');
  const text = element<HTMLButtonElement>('[data-text]');
  const remove = element<HTMLButtonElement>('[data-delete]');
  const cropCenter = element<HTMLButtonElement>('[data-crop-center]');
  const exportButton = element<HTMLButtonElement>('[data-export]');
  const message = element<HTMLElement>('[data-message]');
  const imageName = element<HTMLElement>('[data-image-name]');
  const imageDims = element<HTMLElement>('[data-image-dims]');
  const orientationButtons = root.querySelectorAll<HTMLButtonElement>('[data-orientation]');
  const cropControls = element('[data-crop-controls]');
  const cropPresetButtons = root.querySelectorAll<HTMLButtonElement>('[data-crop-preset]');
  const cropFields = root.querySelectorAll<HTMLInputElement>('[data-crop-field]');
  const cropOverlay = element<SVGSVGElement>('[data-crop-overlay]');
  const sizeControls = element<HTMLFieldSetElement>('[data-size-controls]');
  const sizeForm = element<HTMLFormElement>('[data-output-size]');
  const naturalSize = element<HTMLButtonElement>('[data-natural-size]');
  const aspectLock = element<HTMLInputElement>('[data-aspect-lock]');
  const emptyPreview = element('[data-empty]');
  const selectedDescription = element('[data-selected-description]');
  const annotationCount = element('[data-count]');
  const sceneEmpty = element('[data-scene-empty]');
  const annotationHint = element('[data-annotation-hint]');
  const lookStrips = root.querySelectorAll<HTMLElement>('.look-strip');
  const toolButtons = root.querySelectorAll<HTMLButtonElement>('[data-tool]');
  const panels = root.querySelectorAll<HTMLElement>('[data-panel]');
  const zoomButtons = root.querySelectorAll<HTMLButtonElement>('[data-zoom-step]');
  const zoomLevels = Array.from(zoom.options).slice(1).map(option => Number(option.value));
  /** A slider that edits the document in one undoable gesture: an adjustment, filter strength, or a background setting. */
  interface SliderGesture {
    readonly label: string;
    readonly tool: string;
    readonly slider: HTMLInputElement;
    readonly read: (document: ImageDocument) => number;
    readonly write: (editor: EditorController, value: number) => void;
  }
  const adjustmentControls = ([
    ['brightness', 'brightnessValue'], ['contrast', 'contrastValue'], ['saturation', 'saturationValue'],
    ['exposure', 'exposureValue'],
  ] as const).map(([key, valueText]) => ({
    key,
    label: t[key],
    valueText: t[valueText],
    tool: 'finetune',
    neutral: key === 'exposure' ? 0 : 1,
    button: element<HTMLButtonElement>(`[data-${key}]`),
    panel: element(`[data-${key}-controls]`),
    slider: element<HTMLInputElement>(`[data-${key}-slider]`),
    value: element(`[data-${key}-value]`),
    reset: element<HTMLButtonElement>(`[data-reset-${key}]`),
    read: (document: ImageDocument) => document.adjustments[key],
    write: (editor: EditorController, value: number) => { editor.updateAdjustments({ [key]: value }); },
  }));
  const strengthValue = element('[data-strength-value]');
  const strength: SliderGesture = {
    label: t.filterStrength,
    tool: 'filter',
    slider: element<HTMLInputElement>('[data-strength-slider]'),
    read: document => document.filter?.strength ?? 0,
    write: (editor, value) => {
      const filter = editor.state.document.filter;
      if (filter) editor.updateFilter({ name: filter.name, strength: value });
    },
  };
  const backgroundControls = ([
    ['padding', 'padding', 'paddingValue'], ['corners', 'cornerRadius', 'cornersValue'], ['shadow', 'shadow', 'shadowValue'],
  ] as const).map(([name, key, valueText]) => ({
    key,
    label: t[name],
    valueText: t[valueText],
    tool: 'background',
    slider: element<HTMLInputElement>(`[data-background-${name}-slider]`),
    value: element(`[data-background-${name}-value]`),
    read: (document: ImageDocument) => document.background?.[key] ?? 0,
    write: (editor: EditorController, value: number) => {
      const { background } = editor.state.document;
      if (!background) return;
      editor.updateBackground({ ...background, [key]: value });
      // Padding changes the output's size, so fit it again.
      if (key === 'padding') refreshViewport();
    },
  }));
  const backgroundButtons = root.querySelectorAll<HTMLButtonElement>('[data-background]');
  const defaultBackground: Omit<ImageBackground, 'name'> = { padding: 0.1, cornerRadius: 0.02, shadow: 0.5 };
  const lookButtons = root.querySelectorAll<HTMLButtonElement>('[data-look]');
  const events = new AbortController();
  let active: Session | null = null;
  let viewport: AffineMatrix = identityMatrix();
  let loadVersion = 0;
  let disposed = false;
  let selectionFrame: number | null = null;
  let overflowFrame: number | null = null;
  // A new or reverted image starts in Crop, with its frame ready to drag.
  const defaultTool = 'crop';
  let activeTool = defaultTool;
  // The selected crop preset; each image starts on the first.
  let cropPreset = 0;
  let selectedAdjustment = adjustmentControls[0]!;
  // Filter thumbnails redraw only when what they show changes: the image, its geometry or adjustments.
  let thumbnailsKey = '';
  let thumbnailFrame: number | null = null;
  let previewScale = 1;
  let previewBounds = { width: 0, height: 0, density: 0 };
  let pan = { x: 0, y: 0 };
  let panLimits = { x: 0, y: 0 };
  let spaceHeld = false;
  let panGesture: { pointerId: number; startX: number; startY: number; startPanX: number; startPanY: number } | null = null;
  let wheelZoomAccum = 0;
  let comparing = false;
  let comparePointerId: number | null = null;
  let dragDepth = 0;
  let adjusting: SliderGesture | null = null;
  let adjustmentPointer: { id: number; slider: HTMLInputElement } | null = null;
  const adjustmentKeys = new Set<string>();
  let ignoreAdjustmentInput = false;
  let canceledAdjustmentPointer: number | null = null;
  const canceledAdjustmentKeys = new Set<string>();
  const crop = createCropOverlay(cropOverlay, (rect) => {
    if (disposed) return;
    const bounds = rect ? crop.bounds : null;
    for (const field of cropFields) {
      const key = field.dataset.cropField as keyof Rect;
      field.value = rect ? String(rect[key]) : '';
      if (rect && bounds) {
        field.max = String(key === 'x' ? bounds.width - rect.width : key === 'y' ? bounds.height - rect.height : key === 'width' ? bounds.width - rect.x : bounds.height - rect.y);
      }
    }
    syncControls();
  }, report, commitCrop, () => t.cropInvalid);

  // A released frame or an entered field applies the crop at once, as one undo step, then the
  // view centres on it with the rest of the image dimmed around it.
  function commitCrop(sourceRect: Rect): void {
    if (!active || disposed) return;
    const { editor } = active;
    const document = editor.state.document;
    // An explicit output size keeps its scale relative to the natural size.
    const explicit = document.geometry.outputSize;
    try {
      let size: Size | null = null;
      if (explicit) {
        const before = naturalOutputSize(document);
        const after = naturalOutputSize(updateImageGeometry(document, { crop: sourceRect }));
        size = {
          width: Math.max(1, Math.round(after.width * explicit.width / before.width)),
          height: Math.max(1, Math.round(after.height * explicit.height / before.height)),
        };
      }
      editor.updateGeometry({ crop: sourceRect, outputSize: size });
    }
    catch (error) { report(error); crop.begin(editor.state.document); placeCropCenter(); return; }
    crop.begin(editor.state.document);
    placeCropCenter();
    const output = showOutputSize();
    status(format(t.cropApplied, output));
  }

  function applyOutputSize(size: Size | null): void {
    command(({ editor }) => {
      const current = planImageTransform(editor.state.document).outputSize;
      // Applying unchanged dimensions should retain automatic sizing and redo history.
      const changed = size === null
        ? editor.state.document.geometry.outputSize !== null
        : size.width !== current.width || size.height !== current.height;
      if (size === null || size.width !== current.width || size.height !== current.height) editor.updateGeometry({ outputSize: size });
      const output = planImageTransform(editor.state.document).outputSize;
      outputSize.update(editor.state.document.source.id, output, size === null);
      refreshViewport(changed, changed ? scaledViewport(current, output) : undefined, 380);
      status(format(size === null ? t.naturalSizeRestored : t.outputSizeApplied, output));
    });
  }
  const outputSize = bindOutputSize(sizeForm, applyOutputSize);

  // Leaving Resize, or pressing Done, commits its fields. An invalid draft keeps Resize open.
  function commitOutputSize(): boolean {
    if (activeTool !== 'resize') return true;
    return outputSize.commit(true);
  }

  function scheduleSelection(): void {
    if (disposed || selectionFrame !== null) return;
    selectionFrame = requestAnimationFrame(() => {
      selectionFrame = null;
      const state = active?.editor.state;
      const show = activeTool === 'annotate' && !crop.rect && !adjusting && !comparing;
      const selected = show ? state?.selectedAnnotationId ?? null : null;
      updateSelection(state?.document ?? null, selected, viewport, canvas);
      positionSelectionDelete(remove, state?.document ?? null, selected, viewport, canvas);
    });
  }

  function syncStripFades(): void {
    for (const strip of lookStrips) {
      const scrollable = strip.scrollWidth > strip.clientWidth + 1;
      strip.toggleAttribute('data-fade-left', scrollable && strip.scrollLeft > 2);
      strip.toggleAttribute('data-fade-right', scrollable && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2);
    }
  }

  function renderCompare(): void {
    if (!active || disposed || !comparing || canvas.width <= 0 || canvas.height <= 0) return;
    const document = active.editor.state.document;
    const original = createImageDocument(document.source);
    const { width, height } = previewBounds;
    const unchangedGeometry = document.background === null && document.geometry.rotation === 0 && !document.geometry.flipX && !document.geometry.flipY &&
      document.geometry.outputSize === null && document.geometry.crop.x === 0 && document.geometry.crop.y === 0 &&
      document.geometry.crop.width === document.source.width && document.geometry.crop.height === document.source.height;
    let compareViewport = viewport;
    if (!unchangedGeometry && width > 0 && height > 0) {
      const fit = Math.min(Math.max(1, width - 16) / original.source.width, Math.max(1, height - 16) / original.source.height, 1);
      const scaleX = fit * canvas.width / width;
      const scaleY = fit * canvas.height / height;
      compareViewport = {
        a: scaleX, b: 0, c: 0, d: scaleY,
        e: canvas.width / 2 - original.source.width / 2 * scaleX,
        f: canvas.height / 2 - original.source.height / 2 * scaleY,
      };
    }
    try {
      active.compareRenderer ??= createCanvasRenderer(original.source.id, active.bitmap);
      active.compareRenderer.render(canvas, original, { outputToCanvas: compareViewport });
    } catch (error) { report(error); }
  }

  function startCompare(): void {
    if (!active || disposed || comparing || !hasImageEdits()) return;
    comparing = true;
    active.editor.setPreview(null);
    compareButton.setAttribute('data-comparing', '');
    compareBadge.hidden = false;
    resizeBadge.hidden = true;
    cropOverlay.setAttribute('hidden', '');
    overflowCanvas.hidden = true;
    cropCenter.hidden = true;
    selection.setAttribute('hidden', '');
    remove.hidden = true;
    renderCompare();
  }

  function endCompare(): void {
    if (!comparing) return;
    comparing = false;
    comparePointerId = null;
    compareButton.removeAttribute('data-comparing');
    compareBadge.hidden = true;
    cropOverlay.toggleAttribute('hidden', crop.rect === null);
    if (active && !disposed) {
      active.editor.setPreview(canvas, { outputToCanvas: viewport, uncropped: crop.rect !== null });
      renderOverflow();
      syncControls();
    }
  }

  function status(text: string, error = false): void {
    message.textContent = text;
    message.dataset.kind = error ? 'error' : 'info';
  }

  function report(error: unknown): void {
    status(error instanceof Error ? error.message : t.genericError, true);
  }

  function syncZoomButtons(): void {
    for (const button of zoomButtons) {
      const atLimit = button.dataset.zoomStep === '1'
        ? previewScale >= zoomLevels.at(-1)!
        : previewScale <= zoomLevels[0]!;
      button.disabled = active === null || atLimit;
    }
  }

  // A numeric first preset crops each image to its ratio as it opens; Revert returns there.
  function startingCrop(source: Size): Rect {
    const ratio = presets[0]!.ratio;
    return typeof ratio === 'number' ? fitAspect(source, ratio) : { x: 0, y: 0, width: source.width, height: source.height };
  }

  function hasImageEdits(): boolean {
    const document = active?.editor.state.document;
    if (!document) return false;
    const { source, geometry, adjustments, background, annotations } = document;
    const { crop, rotation, flipX, flipY, outputSize } = geometry;
    const start = startingCrop(source);
    return annotations.length > 0 || rotation !== 0 || flipX || flipY || outputSize !== null ||
      crop.x !== start.x || crop.y !== start.y || crop.width !== start.width || crop.height !== start.height ||
      adjustmentControls.some(control => adjustments[control.key] !== control.neutral) || document.filter !== null || background !== null;
  }

  // Rewriting an unchanged label replaces its text node, and WebKit then drops a click whose press
  // began on that node. Write only labels that change.
  function setText(node: Element, text: string): void {
    if (node.textContent !== text) node.textContent = text;
  }

  function syncControls(): void {
    const state = active?.editor.state;
    const cropping = crop.rect !== null;
    const editingAnnotation = active?.annotationControls?.isEditing ?? false;
    const busy = (state?.isTransactionActive ?? false) && adjusting === null && !editingAnnotation;
    for (const button of toolButtons) {
      const selected = button.dataset.tool === activeTool;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = state === undefined || (busy && !selected);
    }
    for (const panel of panels) panel.hidden = panel.dataset.panel !== activeTool;
    sizeControls.disabled = state === undefined || busy;
    naturalSize.hidden = activeTool !== 'resize';
    naturalSize.disabled = state === undefined || busy || state.document.geometry.outputSize === null;
    undo.disabled = state === undefined || busy || (!state.canUndo && !adjusting && !editingAnnotation);
    redo.disabled = state === undefined || busy || !!adjusting || editingAnnotation || !state.canRedo;
    const edited = hasImageEdits();
    // Revert can cancel an unfinished interaction, including invalid field drafts.
    revert.disabled = state === undefined;
    revert.toggleAttribute('data-unchanged', !edited);
    compareButton.disabled = state === undefined || busy || !edited;
    if (compareButton.disabled && comparing) endCompare();
    marker.disabled = rectangle.disabled = line.disabled = text.disabled = state === undefined || busy;
    const drawingTool = active?.drawing?.tool ?? null;
    marker.setAttribute('aria-pressed', String(drawingTool === 'path'));
    line.setAttribute('aria-pressed', String(drawingTool === 'line'));
    rectangle.setAttribute('aria-pressed', String(drawingTool === 'rectangle'));
    setText(annotationHint, drawingTool
      ? drawingTool === 'path' ? t.markerHint : drawingTool === 'line' ? t.linesHint : t.rectanglesHint
      : t.annotateHint);
    for (const button of orientationButtons) button.disabled = state === undefined || busy;
    cropControls.hidden = !cropping;
    for (const button of cropPresetButtons) {
      button.disabled = state === undefined || busy;
      button.setAttribute('aria-pressed', String(Number(button.dataset.cropPreset) === cropPreset));
    }
    for (const control of adjustmentControls) {
      control.button.disabled = state === undefined || busy;
      control.button.setAttribute('aria-pressed', String(selectedAdjustment === control));
      control.button.toggleAttribute('data-changed', state !== undefined && state.document.adjustments[control.key] !== control.neutral);
      control.panel.dataset.selected = String(selectedAdjustment === control);
      control.slider.value = String(Math.round((state?.document.adjustments[control.key] ?? control.neutral) * 100));
      const relative = Number(control.slider.value) - control.neutral * 100;
      const displayed = control.key === 'exposure' ? `${(relative / 100).toFixed(2)} ${t.exposureUnit}` : String(relative);
      setText(control.value, `${relative > 0 ? '+' : ''}${displayed}`);
      control.slider.disabled = state === undefined || busy;
      const position = (Number(control.slider.value) - Number(control.slider.min)) / (Number(control.slider.max) - Number(control.slider.min));
      const pct = position * 100;
      control.slider.style.setProperty('--range-start', `${Math.min(50, pct)}%`);
      control.slider.style.setProperty('--range-end', `${Math.max(50, pct)}%`);
      control.slider.setAttribute('aria-valuetext', format(control.valueText, { value: control.value.textContent ?? '' }));
      control.reset.disabled = state === undefined || busy || state.document.adjustments[control.key] === control.neutral;
    }
    const filter = state?.document.filter ?? null;
    for (const button of lookButtons) {
      button.disabled = state === undefined || busy;
      button.setAttribute('aria-pressed', String((filter?.name ?? 'original') === button.dataset.look));
    }
    strength.slider.disabled = state === undefined || busy || filter === null;
    // Without a look there is no strength: the disabled slider rests at zero and shows a dash.
    const percent = filter === null ? 0 : Math.round(filter.strength * 100);
    strength.slider.value = String(percent);
    strength.slider.style.setProperty('--range-fill', `${percent}%`);
    strength.slider.setAttribute('aria-valuetext', filter === null ? t.noLook : format(t.strengthValue, { percent }));
    setText(strengthValue, filter === null ? '—' : `${percent}%`);
    const background = state?.document.background ?? null;
    for (const button of backgroundButtons) {
      button.disabled = state === undefined || busy;
      button.setAttribute('aria-pressed', String((background?.name ?? 'none') === button.dataset.background));
    }
    for (const { key, slider, value, valueText } of backgroundControls) {
      slider.disabled = state === undefined || busy || background === null;
      const percent = background === null ? 0 : Math.round(background[key] * 1000) / 10;
      slider.value = String(percent);
      slider.style.setProperty('--range-fill', `${percent / Number(slider.max) * 100}%`);
      slider.setAttribute('aria-valuetext', background === null ? t.noBackground : format(valueText, { percent }));
      setText(value, background === null ? '—' : `${percent}%`);
    }
    scheduleThumbnails();
    syncStripFades();
    const showSelection = activeTool === 'annotate' && !cropping && adjusting === null && !comparing;
    selection.toggleAttribute('hidden', !showSelection);
    canvas.style.pointerEvents = adjusting ? 'none' : '';
    remove.disabled = !state?.selectedAnnotationId || busy;
    // Hide a previous object's action until the next frame positions the new one.
    const selectedId = state?.selectedAnnotationId ?? '';
    if (remove.dataset.annotationId !== selectedId || remove.disabled || !showSelection) remove.hidden = true;
    remove.dataset.annotationId = selectedId;
    exportButton.disabled = state === undefined || busy || (active?.exports ?? 0) > 0;
    setText(exportButton, (active?.exports ?? 0) > 0 ? t.exporting : t.done);
    zoom.disabled = state === undefined;
    syncZoomButtons();
    emptyPreview.hidden = state !== undefined;
    const nodes = state?.document.annotations ?? [];
    const selectedIndex = nodes.findIndex(node => node.id === selectedId);
    const selected = nodes[selectedIndex];
    setText(selectedDescription, selected
      ? format(t.objectSelected, { type: t[annotationLabels[selected.type]], index: selectedIndex + 1 }) : t.noObjectSelected);
    setText(annotationCount, String(nodes.length));
    // Show one annotation hint: getting started, drawing, or editing.
    sceneEmpty.hidden = nodes.length > 0 || drawingTool !== null;
    annotationHint.hidden = nodes.length === 0 && drawingTool === null;
    if (state === undefined) {
      setText(imageName, t.noImage);
      setText(imageDims, '');
    }
    syncResizeBadge();
    if (!overflowCanvas.hidden) scheduleOverflow();
    placeCropCenter();
    scheduleSelection();
  }

  // Thumbnails show each look at full strength on the image as it currently stands: same crop,
  // orientation and adjustments, without annotations.
  function scheduleThumbnails(): void {
    if (!active || disposed || activeTool !== 'filter' || thumbnailFrame !== null) return;
    if (thumbnailKey(active.editor.state.document) === thumbnailsKey) return;
    thumbnailFrame = requestAnimationFrame(() => {
      thumbnailFrame = null;
      if (!active || disposed || activeTool !== 'filter') return;
      const { editor } = active;
      const key = thumbnailKey(editor.state.document);
      try {
        for (const button of lookButtons) {
          const look = button.dataset.look!;
          editor.renderFilterThumbnail(button.querySelector('canvas')!,
            look === 'original' ? null : { name: look as ImageFilterName, strength: 1 });
        }
        // Only a complete pass counts as drawn, so a failed one is tried again on the next change.
        thumbnailsKey = key;
      } catch (error) { report(error); }
    });
  }

  function thumbnailKey(document: ImageDocument): string {
    return JSON.stringify([document.source, document.geometry, document.adjustments]);
  }

  // A refit after a crop or resize moves the view smoothly; any new input or layout change ends it at once.
  let viewportMotion: number | null = null;
  // The frame the crop view is centered on. Applying a crop leaves it, so the view stays put
  // until the user centers it; entering Crop or changing orientation centers it.
  let cropFocus: Rect | null = null;
  function stopViewportMotion(): void {
    if (viewportMotion !== null) cancelAnimationFrame(viewportMotion);
    viewportMotion = null;
  }

  function scheduleOverflow(): void {
    if (disposed || overflowFrame !== null) return;
    overflowFrame = requestAnimationFrame(() => {
      overflowFrame = null;
      renderOverflow();
    });
  }

  // Renders the portion of the image that extends past the stage behind the translucent editor chrome.
  function renderOverflow(imageSmoothingQuality?: ImageSmoothingQuality): void {
    if (disposed || !active || comparing || canvas.width <= 0 || canvas.height <= 0) {
      overflowCanvas.hidden = true;
      return;
    }
    const document = active.editor.state.document;
    const shown = crop.rect !== null ? uncroppedDocument(document) : document;
    const output = planImageTransform(shown).outputSize;
    const imgLeft = viewport.e;
    const imgTop = viewport.f;
    const imgRight = viewport.e + viewport.a * output.width;
    const imgBottom = viewport.f + viewport.d * output.height;
    const overflows = imgLeft < -0.5 || imgTop < -0.5 || imgRight > canvas.width + 0.5 || imgBottom > canvas.height + 0.5;
    if (!overflows) {
      overflowCanvas.hidden = true;
      return;
    }
    const wbBox = workbench.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    if (wbBox.width <= 0 || wbBox.height <= 0 || stageBox.width <= 0 || stageBox.height <= 0) {
      overflowCanvas.hidden = true;
      return;
    }
    const density = window.devicePixelRatio || 1;
    const bw = Math.max(1, Math.round(wbBox.width * density));
    const bh = Math.max(1, Math.round(wbBox.height * density));
    if (overflowCanvas.width !== bw) overflowCanvas.width = bw;
    if (overflowCanvas.height !== bh) overflowCanvas.height = bh;
    overflowCanvas.hidden = false;
    const scaleX = (stageBox.width / canvas.width) * (bw / wbBox.width);
    const scaleY = (stageBox.height / canvas.height) * (bh / wbBox.height);
    const stageX = (stageBox.left - wbBox.left) * bw / wbBox.width;
    const stageY = (stageBox.top - wbBox.top) * bh / wbBox.height;
    const overflowViewport: AffineMatrix = {
      a: viewport.a * scaleX,
      b: 0,
      c: 0,
      d: viewport.d * scaleY,
      e: stageX + viewport.e * scaleX,
      f: stageY + viewport.f * scaleY,
    };
    try {
      active.overflowRenderer ??= createCanvasRenderer(document.source.id, active.bitmap);
      active.overflowRenderer.render(overflowCanvas, shown, {
        outputToCanvas: overflowViewport,
        ...(imageSmoothingQuality === undefined ? {} : { imageSmoothingQuality }),
      });
      // Clear strictly inside the stage so transparent PNGs never double-blend and edges never leave a 1px seam.
      const clearX = Math.ceil(stageX);
      const clearY = Math.ceil(stageY);
      const clearW = Math.floor(stageX + stageBox.width * bw / wbBox.width) - clearX;
      const clearH = Math.floor(stageY + stageBox.height * bh / wbBox.height) - clearY;
      if (clearW > 0 && clearH > 0) overflowCanvas.getContext('2d')?.clearRect(clearX, clearY, clearW, clearH);
    } catch (error) { report(error); }
  }

  function showViewport(next: AffineMatrix, imageSmoothingQuality?: ImageSmoothingQuality): void {
    viewport = next;
    if (comparing) renderCompare();
    else active?.editor.setPreview(canvas, {
      outputToCanvas: next,
      uncropped: crop.rect !== null,
      ...(imageSmoothingQuality === undefined ? {} : { imageSmoothingQuality }),
    });
    crop.update(next, canvas);
    if (comparing) cropOverlay.setAttribute('hidden', '');
    renderOverflow(imageSmoothingQuality);
    placeCropCenter();
  }

  function naturalOutputSize(document: ImageDocument): Size {
    return planImageTransform(
      document.geometry.outputSize === null ? document : updateImageGeometry(document, { outputSize: null }),
    ).outputSize;
  }

  function syncResizeBadge(): void {
    const document = active?.editor.state.document;
    const show = !!document && activeTool === 'resize' && !comparing && document.geometry.outputSize !== null;
    resizeBadge.hidden = !show;
    if (!show) return;
    const output = planImageTransform(document).outputSize;
    const natural = naturalOutputSize(document);
    const pctW = Math.round((output.width / natural.width) * 100);
    const pctH = Math.round((output.height / natural.height) * 100);
    const scaleLabel = Math.abs(pctW - pctH) <= 1 ? `${pctW}%` : `${pctW}% × ${pctH}%`;
    setText(resizeBadge, `${output.width} × ${output.height} · ${scaleLabel}`);
  }

  // Shows the output dimensions in the top bar and the Resize fields.
  function showOutputSize(): Size {
    const document = active!.editor.state.document;
    const output = planImageTransform(document).outputSize;
    outputSize.update(document.source.id, output);
    setText(imageName, active!.name);
    setText(imageDims, ` · ${output.width} × ${output.height}`);
    syncResizeBadge();
    return output;
  }

  function cropOffCenter(): boolean {
    const frame = crop.initial;
    return !!frame && !!cropFocus && (frame.x !== cropFocus.x || frame.y !== cropFocus.y ||
      frame.width !== cropFocus.width || frame.height !== cropFocus.height);
  }

  // The button sits at the center of the applied frame, hidden while it is dragged or moving.
  function placeCropCenter(): void {
    const frame = crop.rect;
    const show = !!frame && !comparing && cropOffCenter() && viewportMotion === null && !cropOverlay.hasAttribute('data-dragging');
    cropCenter.hidden = !show;
    if (!show || !frame) return;
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || canvas.width <= 0) return;
    const x = (viewport.a * (frame.x + frame.width / 2) + viewport.e) * box.width / canvas.width;
    const y = (viewport.d * (frame.y + frame.height / 2) + viewport.f) * box.height / canvas.height;
    cropCenter.style.left = `${x}px`;
    cropCenter.style.top = `${y}px`;
  }

  function centerCrop(): void {
    if (!crop.rect || !crop.initial || !cropOffCenter()) return;
    cropFocus = crop.initial;
    pan = { x: 0, y: 0 };
    refreshViewport(true);
    status(t.cropCentered);
  }

  // Begins or resyncs the crop frame; a new orientation or visit centers the view on it.
  function beginCrop(refocus: boolean): void {
    if (!active) return;
    crop.begin(active.editor.state.document);
    if (refocus || !cropFocus) cropFocus = crop.initial;
  }

  // Critically damped spring normalized to [0, 1]: zero velocity at rest and settle, with a
  // gentle start and long, weightless deceleration that feels natural to the human eye.
  const springOmega = 7.2;
  const springNorm = 1 - (1 + springOmega) * Math.exp(-springOmega);
  function springEase(t: number): number {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const s = t * springOmega;
    return (1 - (1 + s) * Math.exp(-s)) / springNorm;
  }

  // Maps the current on-canvas image rectangle into the new output coordinate space so a size
  // change starts from the exact pixels on screen and eases smoothly to the target viewport.
  function scaledViewport(fromOutput: Size, toOutput: Size): AffineMatrix {
    return {
      a: viewport.a * fromOutput.width / toOutput.width,
      b: 0,
      c: 0,
      d: viewport.d * fromOutput.height / toOutput.height,
      e: viewport.e,
      f: viewport.f,
    };
  }

  function moveViewport(from: AffineMatrix, to: AffineMatrix, output: Size, duration: number): void {
    showViewport(from, 'medium');
    const fromCx = from.e + from.a * output.width / 2;
    const toCx = to.e + to.a * output.width / 2;
    const fromCy = from.f + from.d * output.height / 2;
    const toCy = to.f + to.d * output.height / 2;
    let start: number | null = null;
    const step = (time: number): void => {
      if (start === null) start = time;
      const t = Math.min(1, Math.max(0, (time - start) / duration));
      if (t >= 1) {
        showViewport(to, 'high');
        scheduleSelection();
        viewportMotion = null;
        placeCropCenter();
        return;
      }
      const k = springEase(t);
      // Geometric scale interpolation matches human logarithmic size perception while keeping the center steady.
      const a = from.a > 0 && to.a > 0 ? from.a * (to.a / from.a) ** k : from.a + (to.a - from.a) * k;
      const d = from.d > 0 && to.d > 0 ? from.d * (to.d / from.d) ** k : from.d + (to.d - from.d) * k;
      const e = fromCx + (toCx - fromCx) * k - a * output.width / 2;
      const f = fromCy + (toCy - fromCy) * k - d * output.height / 2;
      showViewport({ a, b: 0, c: 0, d, e, f }, 'medium');
      scheduleSelection();
      viewportMotion = requestAnimationFrame(step);
    };
    viewportMotion = requestAnimationFrame(step);
  }

  function refreshViewport(animate = false, fromViewport: AffineMatrix = viewport, duration = 180): void {
    stopViewportMotion();
    if (active === null || disposed) return;
    active.pointers?.cancel();
    active.handles?.cancel();
    active.drawing?.cancel();
    const output = showOutputSize();
    const { width, height } = stage.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const density = window.devicePixelRatio || 1;
    if (adjustmentPointer && (width !== previewBounds.width || height !== previewBounds.height || density !== previewBounds.density)) finishAdjustment(false);
    previewBounds = { width, height, density };
    const bitmapWidth = Math.max(1, Math.round(width * density));
    const bitmapHeight = Math.max(1, Math.round(height * density));
    const resized = canvas.width !== bitmapWidth || canvas.height !== bitmapHeight;
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    // In Crop the view frames the crop over the whole image, at the size the cropped image will
    // have; elsewhere it frames the output.
    if (!crop.rect) cropFocus = null;
    const focus = crop.rect ? cropFocus ?? crop.initial! : { x: 0, y: 0, ...output };
    const document = active.editor.state.document;
    let scale = zoom.value === 'fit' ? Math.min(Math.max(1, width - 16) / focus.width, Math.max(1, height - 16) / focus.height, 1) : Number(zoom.value);
    // In Resize, hold Fit zoom at the natural image's fit scale so both downscaling and upscaling
    // visibly scale the preview (upscaling extrapolates seamlessly behind the translucent chrome).
    if (activeTool === 'resize' && zoom.value === 'fit' && document.geometry.outputSize !== null) {
      const natural = naturalOutputSize(document);
      scale = Math.min(Math.max(1, width - 16) / natural.width, Math.max(1, height - 16) / natural.height, 1);
    }
    previewScale = scale;
    syncZoomButtons();
    zoom.options[0]!.textContent = zoom.value === 'fit' ? `${Math.round(scale * 100)}%` : t.zoomFit;
    if (zoom.value === 'fit') pan = { x: 0, y: 0 };
    const maxPanX = zoom.value === 'fit' ? 0 : Math.max(0, (focus.width * scale - width) / 2 + 48);
    const maxPanY = zoom.value === 'fit' ? 0 : Math.max(0, (focus.height * scale - height) / 2 + 48);
    panLimits = { x: maxPanX, y: maxPanY };
    pan.x = Math.max(-maxPanX, Math.min(maxPanX, pan.x));
    pan.y = Math.max(-maxPanY, Math.min(maxPanY, pan.y));
    stage.toggleAttribute('data-pan-ready', spaceHeld && zoom.value !== 'fit' && (maxPanX > 0 || maxPanY > 0));
    // CSS pixels and backing pixels can differ, including from rounded DPR sizes.
    const scaleX = scale * bitmapWidth / width;
    const scaleY = scale * bitmapHeight / height;
    const next = {
      a: scaleX, b: 0, c: 0, d: scaleY,
      e: bitmapWidth / 2 - (focus.x + focus.width / 2) * scaleX + pan.x * bitmapWidth / width,
      f: bitmapHeight / 2 - (focus.y + focus.height / 2) * scaleY + pan.y * bitmapHeight / height,
    };
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const sameViewport = Math.abs(fromViewport.a - next.a) < 1e-6 && Math.abs(fromViewport.d - next.d) < 1e-6 &&
      Math.abs(fromViewport.e - next.e) < 1e-6 && Math.abs(fromViewport.f - next.f) < 1e-6;
    if (animate && !resized && !reduceMotion && !sameViewport) moveViewport(fromViewport, next, output, duration);
    else showViewport(next);
    placeCropCenter();
    active.inlineText?.sync();
    syncStripFades();
    scheduleSelection();
  }

  function watchDensity(): void {
    // A display change can alter density without resizing the CSS viewport.
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener('change', () => {
      watchDensity();
      refreshViewport();
    }, { once: true, signal: events.signal });
  }

  function retire(session: Session): void {
    if (active === session) {
      if (overflowFrame !== null) { cancelAnimationFrame(overflowFrame); overflowFrame = null; }
      endCompare(); crop.end(); finishAdjustment(false); overflowCanvas.hidden = true;
    }
    session.compareRenderer?.dispose();
    session.overflowRenderer?.dispose();
    session.inlineText?.dispose();
    session.annotationControls?.dispose();
    session.unsubscribe();
    session.handles?.dispose();
    session.drawing?.dispose();
    session.pointers?.dispose();
    session.editor.dispose();
    session.retired = true;
    // Encoding may still be using this source after the user opens another file.
    if (session.exports === 0) session.bitmap.close();
  }

  async function openImage(source: Blob | HTMLCanvasElement, name = source instanceof File ? source.name : 'image'): Promise<void> {
    if (disposed) throw new Error('Editor has been destroyed.');
    const version = ++loadVersion;
    status(format(t.opening, { name }));
    let bitmap: ImageBitmap | undefined;
    let next: Session | undefined;
    try {
      bitmap = await createImageBitmap(source);
      if (disposed || version !== loadVersion) {
        bitmap.close();
        return;
      }
      const opened = createImageDocument({ id: crypto.randomUUID(), width: bitmap.width, height: bitmap.height });
      const editor = createEditorController(updateImageGeometry(opened, { crop: startingCrop(opened.source) }), bitmap, {
        onError: (error) => { if (active === next) report(error); },
      });
      next = { editor, bitmap, name, compareRenderer: null, overflowRenderer: null, pointers: null, handles: null, drawing: null, annotationControls: null, inlineText: null, unsubscribe: () => {}, exports: 0, retired: false };
      if (active) retire(active);
      active = next;
      activeTool = defaultTool;
      selectedAdjustment = adjustmentControls[0]!;
      cropPreset = 0;
      crop.setAspect(presets[0]!.ratio, false);
      pan = { x: 0, y: 0 };
      zoom.value = 'fit';
      next.pointers = bindAnnotationPointerEvents(canvas, editor, {
        getOutputToCanvas: () => viewport,
        tolerance: 6,
        onError: report,
      });
      next.unsubscribe = editor.subscribe(syncControls);
      next.handles = bindAnnotationHandles(selection, editor, () => viewport, report);
      next.drawing = bindShapeDrawing(selection, editor, () => viewport, report, tool => {
        syncControls();
        next?.annotationControls?.sync();
        status(tool ? tool === 'path' ? t.markerHint : tool === 'line' ? t.drawLine : t.drawRectangle : t.drawingOff);
      });
      const drawing = next.drawing;
      next.annotationControls = bindAnnotationControls(
        element('[data-panel="annotate"]'),
        editor,
        report,
        (tool, change) => drawing.setStyle(tool, change),
        () => drawing.tool ? { tool: drawing.tool, style: drawing.getStyle(drawing.tool) } : null,
        t,
      );
      next.inlineText = bindInlineText(element('[data-inline-text-layer]'), canvas, editor, () => viewport,
        next.annotationControls, report);
      cropFocus = null;
      if (activeTool === 'crop') beginCrop(true);
      refreshViewport();
      syncControls();
      status(format(cropOnly ? t.openedForCrop : t.opened, { name }));
    } catch (error) {
      if (next) {
        retire(next);
        if (active === next) active = null;
      } else bitmap?.close();
      if (!disposed && version === loadVersion) {
        syncControls();
        status(format(t.openFailed, { name, reason: error instanceof Error ? error.message : t.chooseAnotherImage }), true);
        throw error;
      }
    }
  }

  // Crops are applied as they are made, so leaving Crop only drops the frame and its view.
  function endCrop(): void {
    if (!crop.rect || !active) return;
    crop.end();
    refreshViewport();
  }

  function command(action: (session: Session) => void): void {
    if (active === null || disposed) return;
    try {
      endCompare();
      active.pointers?.cancel();
      active.handles?.cancel();
      active.drawing?.cancel();
      active.inlineText?.finish(true);
      active.annotationControls?.finish(true);
      finishAdjustment(true);
      crop.cancelGesture();
      action(active);
      if (activeTool !== 'crop') endCrop();
    } catch (error) { report(error); }
  }

  function finishAdjustment(commit: boolean): void {
    const interacting = !!adjusting || !!adjustmentPointer || adjustmentKeys.size > 0;
    if (!commit && interacting) {
      canceledAdjustmentPointer = adjustmentPointer?.id ?? null;
      for (const key of adjustmentKeys) canceledAdjustmentKeys.add(key);
    }
    adjustmentPointer = null;
    adjustmentKeys.clear();
    if (interacting) ignoreAdjustmentInput = !commit;
    if (!adjusting || !active) return;
    const control = adjusting;
    adjusting = null;
    try {
      if (commit) active.editor.commitTransaction();
      else active.editor.cancelTransaction();
      if (!disposed) {
        status(format(commit ? t.adjustmentApplied : t.adjustmentCanceled, { name: control.label }));
        // Canceling padding restores the output's size.
        if (!commit && control.tool === 'background') refreshViewport();
      }
    } catch (error) { report(error); }
  }

  function updateAdjustment(gesture: SliderGesture, value: number): void {
    if (!active || disposed) return;
    // Cropping and canceled gestures ignore slider input; show the document's value again.
    if (crop.rect || ignoreAdjustmentInput) { syncControls(); return; }
    if (adjusting && adjusting !== gesture) finishAdjustment(true);
    if (adjusting === null) {
      if (gesture.read(active.editor.state.document) === value) return;
      active.pointers?.cancel();
      active.handles?.cancel();
      adjusting = gesture;
      selectedAdjustment = adjustmentControls.find(control => control === gesture) ?? selectedAdjustment;
      activeTool = gesture.tool;
      // The controller publishes synchronously. Mark ownership first so that
      // notification cannot briefly disable the range and release its pointer.
      try { active.editor.beginTransaction(); }
      catch (error) { adjusting = null; syncControls(); report(error); return; }
      syncControls();
    }
    try { gesture.write(active.editor, value); }
    catch (error) { report(error); }
  }

  function addText(): void {
    command(({ editor, drawing, inlineText }) => {
      drawing?.setTool(null);
      const { width, height } = planImageTransform(editor.state.document).outputSize;
      // Whole pixels keep the Size field readable.
      const fontSize = Math.max(1, Math.round(Math.min(width, height) * 0.12));
      const bounds = measureAnnotationText(t.newText, fontSize);
      const id = crypto.randomUUID();
      editor.addAnnotation({
        id, transform: identityMatrix(), opacity: 1,
        type: 'text', text: t.newText, fontSize,
        position: { x: (width - bounds.width) / 2 - bounds.x, y: (height - bounds.height) / 2 - bounds.y },
        fill: { r: 255, g: 255, b: 255, a: 1 },
      });
      editor.selectAnnotation(id);
      inlineText?.start();
      status(t.typeOnImage);
    });
  }

  function orient(action: string): void {
    command(({ editor }) => {
      const geometry = editor.state.document.geometry;
      const turns = Math.round(geometry.rotation / (Math.PI / 2));
      if (action === 'left' || action === 'right') {
        editor.updateGeometry({
          rotation: ((turns + (action === 'left' ? 3 : 1)) % 4) * Math.PI / 2,
          outputSize: geometry.outputSize ? { width: geometry.outputSize.height, height: geometry.outputSize.width } : null,
        });
        status(action === 'left' ? t.rotatedLeft : t.rotatedRight);
      } else if (action === 'horizontal' || action === 'vertical') {
        // Core flips precede rotation; the UI flips along the displayed axes.
        const axis = (action === 'horizontal') !== (turns % 2 !== 0) ? 'flipX' : 'flipY';
        editor.updateGeometry({ [axis]: !geometry[axis] });
        status(action === 'horizontal' ? t.flippedHorizontally : t.flippedVertically);
      }
      if (activeTool === 'crop') beginCrop(true);
      pan = { x: 0, y: 0 };
      refreshViewport();
    });
  }

  async function exportPng(): Promise<void> {
    if (!active || disposed || active.exports > 0) return;
    endCompare();
    if (!commitOutputSize()) return;
    try {
      active.inlineText?.finish(true);
      active.annotationControls?.finish(true);
      active.drawing?.setTool(null);
      finishAdjustment(true);
    }
    catch (error) { report(error); return; }
    const session = active;
    if (!session || session.exports > 0 || session.editor.state.isTransactionActive) return;
    session.exports++;
    syncControls();
    try {
      const output = planImageTransform(session.editor.state.document).outputSize;
      const png = await session.editor.exportPng();
      if (disposed) return;
      await onExport({ blob: png, filename: `${session.name.replace(/\.[^.]+$/, '') || 'image'}-edited.png` });
      if (active === session) status(format(t.exported, output));
    } catch (error) {
      if (!disposed && active === session) report(error);
    } finally {
      session.exports--;
      if (session.retired && session.exports === 0) session.bitmap.close();
      if (!disposed) {
        syncControls();
      }
    }
  }

  const listen = { signal: events.signal };
  // New input ends a refit in progress, so the frame is where the pointer expects it.
  stage.addEventListener('pointerdown', () => { if (viewportMotion !== null) refreshViewport(); }, { ...listen, capture: true });
  for (const button of toolButtons) button.addEventListener('click', () => {
    if (!active || disposed || (active.editor.state.isTransactionActive && !adjusting && !active.annotationControls?.isEditing)) return;
    if (activeTool === button.dataset.tool) return;
    if (!commitOutputSize()) return;
    command(({ editor, drawing }) => {
      const previousTool = activeTool;
      activeTool = button.dataset.tool!;
      if (activeTool === 'annotate') {
        if (editor.state.selectedAnnotationId === null) drawing?.setTool('path');
      } else {
        drawing?.setTool(null);
      }
      if (activeTool === 'crop') {
        beginCrop(true);
        status(t.cropHint);
        refreshViewport();
      } else if (activeTool === 'resize' || previousTool === 'resize') {
        refreshViewport(true, viewport, 340);
      }
      syncControls();
      active?.annotationControls?.sync();
    });
  }, listen);
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = ''; // Selecting the same file again should reopen it.
    // Native file errors are shown in the editor; API callers receive the rejection.
    if (chosen) void openImage(chosen).catch(() => {});
  }, listen);
  for (const [button, tool] of [[marker, 'path'], [rectangle, 'rectangle'], [line, 'line']] as const) {
    button.addEventListener('click', () => {
      const selected = active?.drawing?.tool ?? null;
      command(({ drawing }) => {
        activeTool = 'annotate';
        drawing?.setTool(selected === tool ? null : tool);
        syncControls();
        active?.annotationControls?.sync();
      });
    }, listen);
  }
  text.addEventListener('click', addText, listen);
  function history(direction: 'undo' | 'redo'): void {
    command(({ editor }) => {
      const before = editor.state.document.geometry;
      const prevOutput = planImageTransform(editor.state.document).outputSize;
      editor[direction]();
      const after = editor.state.document.geometry;
      // The view keeps its place unless the orientation, and so the crop view's space, changed.
      if (activeTool === 'crop') beginCrop(before.rotation !== after.rotation || before.flipX !== after.flipX || before.flipY !== after.flipY);
      const nextOutput = planImageTransform(editor.state.document).outputSize;
      const resizeChanged = activeTool === 'resize' && (prevOutput.width !== nextOutput.width || prevOutput.height !== nextOutput.height);
      refreshViewport(resizeChanged, resizeChanged ? scaledViewport(prevOutput, nextOutput) : undefined, 380);
    });
  }
  undo.addEventListener('click', () => history('undo'), listen);
  redo.addEventListener('click', () => history('redo'), listen);
  revert.addEventListener('click', () => {
    if (!active || disposed) return;
    try {
      active.pointers?.cancel();
      active.handles?.cancel();
      active.drawing?.setTool(null);
      active.inlineText?.finish(false);
      active.annotationControls?.finish(false);
      finishAdjustment(false);
      crop.end();
      const { editor } = active;
      // Back to where the image opened, as one undo step: the original, cropped to a numeric first preset.
      editor.beginTransaction();
      try {
        editor.revert();
        editor.updateGeometry({ crop: startingCrop(editor.state.document.source) });
      } catch (error) { editor.cancelTransaction(); throw error; }
      editor.commitTransaction();
      activeTool = defaultTool;
      cropFocus = null;
      cropPreset = 0;
      crop.setAspect(presets[0]!.ratio, false);
      if (activeTool === 'crop') beginCrop(true);
      selectedAdjustment = adjustmentControls[0]!;
      pan = { x: 0, y: 0 };
      zoom.value = 'fit';
      outputSize.update(editor.state.document.source.id, planImageTransform(editor.state.document).outputSize, true);
      aspectLock.checked = true;
      refreshViewport();
      syncControls();
      status(t.reverted);
    } catch (error) { report(error); }
  }, listen);
  for (const button of orientationButtons) button.addEventListener('click', () => orient(button.dataset.orientation!), listen);
  for (const button of cropPresetButtons) button.addEventListener('click', () => command(() => {
    cropPreset = Number(button.dataset.cropPreset);
    crop.setAspect(presets[cropPreset]!.ratio);
    syncControls();
  }), listen);
  for (const control of adjustmentControls) {
    control.reset.addEventListener('click', () => {
      command(({ editor }) => editor.updateAdjustments({ [control.key]: control.neutral }));
      control.slider.focus({ preventScroll: true });
    }, listen);
    control.slider.addEventListener('dblclick', () => {
      if (!active || active.editor.state.document.adjustments[control.key] === control.neutral) return;
      command(({ editor }) => editor.updateAdjustments({ [control.key]: control.neutral }));
    }, listen);
    control.slider.addEventListener('focus', () => {
      selectedAdjustment = control;
      syncControls();
    }, listen);
    control.button.addEventListener('click', () => command(() => {
      activeTool = 'finetune';
      selectedAdjustment = control;
      syncControls();
      control.slider.focus({ preventScroll: true });
    }), listen);
    bindSlider(control);
  }
  bindSlider(strength);
  for (const control of backgroundControls) bindSlider(control);
  // Pointer drags and held keys each become one undo step; Escape cancels the gesture.
  function bindSlider(gesture: SliderGesture): void {
    const { slider } = gesture;
    slider.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      ignoreAdjustmentInput = false;
      canceledAdjustmentPointer = null;
      canceledAdjustmentKeys.clear();
      adjustmentPointer = { id: event.pointerId, slider };
    }, listen);
    slider.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) return;
      if (!event.repeat && adjustmentKeys.size === 0) {
        ignoreAdjustmentInput = false;
        canceledAdjustmentPointer = null;
        canceledAdjustmentKeys.clear();
      }
      adjustmentKeys.add(event.key);
    }, listen);
    slider.addEventListener('input', () => updateAdjustment(gesture, slider.valueAsNumber / 100), listen);
    slider.addEventListener('change', () => {
      if (!adjustmentPointer && adjustmentKeys.size === 0) finishAdjustment(true);
    }, listen);
    slider.addEventListener('blur', () => {
      if (adjustmentPointer?.slider !== slider) finishAdjustment(true);
    }, listen);
  }
  for (const button of lookButtons) button.addEventListener('click', () => command(({ editor }) => {
    activeTool = 'filter';
    const look = button.dataset.look!;
    const label = t[lookLabels[look as keyof typeof lookLabels]];
    // A new look keeps the current strength, so trying looks compares like with like. A look at
    // 0% shows nothing, so the next one starts at full strength instead. As a one-step transaction it
    // previews at display resolution first, as slider changes do, then refines from the original.
    editor.beginTransaction();
    try { editor.updateFilter(look === 'original' ? null : { name: look as ImageFilterName, strength: editor.state.document.filter?.strength || 1 }); }
    catch (error) { editor.cancelTransaction(); throw error; }
    editor.commitTransaction();
    status(look === 'original' ? t.filterRemoved : format(t.filterApplied, { name: label }));
  }), listen);
  for (const button of backgroundButtons) {
    const name = button.dataset.background as keyof typeof backgroundLabels;
    if (name !== 'none' && !cropOnly) renderBackgroundThumbnail(button.querySelector('canvas')!, name);
    button.addEventListener('click', () => command(({ editor }) => {
      activeTool = 'background';
      // A new background keeps the current padding, corners, and shadow.
      editor.updateBackground(name === 'none' ? null : { ...defaultBackground, ...editor.state.document.background, name });
      refreshViewport();
      status(name === 'none' ? t.backgroundRemoved : format(t.backgroundApplied, { name: t[backgroundLabels[name]] }));
    }), listen);
  }
  naturalSize.addEventListener('click', () => applyOutputSize(null), listen);
  for (const strip of lookStrips) strip.addEventListener('scroll', syncStripFades, { ...listen, passive: true });
  // Press-and-hold Compare original (pointer or keyboard) without touching document history.
  compareButton.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || compareButton.disabled) return;
    comparePointerId = event.pointerId;
    compareButton.setPointerCapture(event.pointerId);
    startCompare();
  }, listen);
  const stopComparePointer = (event: PointerEvent): void => {
    if (comparePointerId !== event.pointerId) return;
    if (compareButton.hasPointerCapture(event.pointerId)) compareButton.releasePointerCapture(event.pointerId);
    endCompare();
  };
  compareButton.addEventListener('pointerup', stopComparePointer, listen);
  compareButton.addEventListener('pointercancel', stopComparePointer, listen);
  compareButton.addEventListener('lostpointercapture', stopComparePointer, listen);
  compareButton.addEventListener('keydown', event => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat && !compareButton.disabled) {
      event.preventDefault();
      startCompare();
    }
  }, listen);
  compareButton.addEventListener('keyup', event => {
    if (event.key === ' ' || event.key === 'Enter') endCompare();
  }, listen);
  compareButton.addEventListener('blur', endCompare, listen);
  // Drag-and-drop image files onto the editor.
  workbench.addEventListener('dragenter', event => {
    if (!opensFiles || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragDepth++;
    dropOverlay.hidden = false;
  }, listen);
  workbench.addEventListener('dragover', event => {
    if (!opensFiles || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, listen);
  workbench.addEventListener('dragleave', () => {
    if (dragDepth <= 0) return;
    if (--dragDepth === 0) dropOverlay.hidden = true;
  }, listen);
  workbench.addEventListener('drop', event => {
    if (!opensFiles) return;
    dragDepth = 0;
    dropOverlay.hidden = true;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    event.preventDefault();
    const imageFile = Array.from(files).find(item => item.type.startsWith('image/')) ?? files[0];
    if (imageFile) void openImage(imageFile).catch(() => {});
  }, listen);
  // Paste an image from the clipboard when not editing a text or number field.
  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    if (target instanceof HTMLTextAreaElement || (target as HTMLElement).isContentEditable) return true;
    if (target instanceof HTMLInputElement) {
      return !['range', 'checkbox', 'radio', 'button', 'file'].includes(target.type);
    }
    return false;
  }
  const onPaste = (event: ClipboardEvent): void => {
    if (disposed || !opensFiles || isEditableTarget(event.composedPath()[0] ?? null)) return;
    const items = event.clipboardData?.files;
    if (!items?.length) return;
    const imageFile = Array.from(items).find(item => item.type.startsWith('image/'));
    if (!imageFile) return;
    event.preventDefault();
    void openImage(imageFile).catch(() => {});
  };
  root.addEventListener('paste', event => onPaste(event as ClipboardEvent), listen);
  host.addEventListener('paste', event => onPaste(event as ClipboardEvent), listen);
  // Zoomed panning (Space + drag, middle-mouse drag, or wheel) and Ctrl/pinch wheel zoom.
  function endPan(pointerId?: number): void {
    if (!panGesture || (pointerId !== undefined && panGesture.pointerId !== pointerId)) return;
    const id = panGesture.pointerId;
    panGesture = null;
    stage.removeAttribute('data-panning');
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
  stage.addEventListener('pointerdown', event => {
    if (disposed || !active || comparing || zoom.value === 'fit') return;
    const middle = event.button === 1;
    const spaceDrag = event.button === 0 && event.isPrimary && spaceHeld;
    if (!middle && !spaceDrag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    panGesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startPanX: pan.x, startPanY: pan.y };
    stage.setPointerCapture(event.pointerId);
    stage.setAttribute('data-panning', '');
  }, { ...listen, capture: true });
  stage.addEventListener('pointermove', event => {
    if (!panGesture || panGesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    pan.x = panGesture.startPanX + (event.clientX - panGesture.startX);
    pan.y = panGesture.startPanY + (event.clientY - panGesture.startY);
    refreshViewport();
  }, listen);
  stage.addEventListener('pointerup', event => endPan(event.pointerId), listen);
  stage.addEventListener('pointercancel', event => endPan(event.pointerId), listen);
  stage.addEventListener('lostpointercapture', event => endPan(event.pointerId), listen);
  stage.addEventListener('wheel', event => {
    // A crop-only editor has no zoom: the view always frames the crop.
    if (disposed || !active || comparing || cropOnly) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      wheelZoomAccum += event.deltaY;
      if (Math.abs(wheelZoomAccum) < 24) return;
      const stepIn = wheelZoomAccum < 0;
      wheelZoomAccum = 0;
      const next = stepIn
        ? zoomLevels.find(value => value > previewScale + 1e-6)
        : [...zoomLevels].reverse().find(value => value < previewScale - 1e-6);
      if (next !== undefined) {
        zoom.value = String(next);
        refreshViewport();
      }
    } else if (zoom.value !== 'fit' && (panLimits.x > 0 || panLimits.y > 0)) {
      event.preventDefault();
      pan.x -= event.deltaX;
      pan.y -= event.deltaY;
      refreshViewport();
    }
  }, { ...listen, passive: false });
  window.addEventListener('pointerup', event => {
    if (adjustmentPointer?.id === event.pointerId) finishAdjustment(true);
    if (canceledAdjustmentPointer === event.pointerId) {
      // Firefox can emit one last range input after pointerup. Keep a canceled
      // drag suppressed through that native event turn, including its change.
      const id = event.pointerId;
      window.setTimeout(() => {
        if (disposed || canceledAdjustmentPointer !== id) return;
        canceledAdjustmentPointer = null;
        if (canceledAdjustmentKeys.size === 0) ignoreAdjustmentInput = false;
      }, 0);
    } else if (event.isPrimary && event.button === 0 && canceledAdjustmentKeys.size === 0) ignoreAdjustmentInput = false;
  }, listen);
  const cancelAdjustmentPointer = (event: PointerEvent): void => {
    if (adjustmentPointer?.id === event.pointerId) finishAdjustment(false);
  };
  window.addEventListener('pointercancel', cancelAdjustmentPointer, listen);
  root.addEventListener('lostpointercapture', event => cancelAdjustmentPointer(event as PointerEvent), listen);
  window.addEventListener('keyup', event => {
    canceledAdjustmentKeys.delete(event.key);
    if (!adjustmentKeys.delete(event.key)) {
      if (canceledAdjustmentPointer === null && canceledAdjustmentKeys.size === 0) ignoreAdjustmentInput = false;
      return;
    }
    if (adjustmentKeys.size === 0) finishAdjustment(true);
  }, listen);
  window.addEventListener('blur', () => { finishAdjustment(false); endCompare(); endPan(); spaceHeld = false; stage.removeAttribute('data-pan-ready'); }, listen);
  // Undo/Redo shortcuts (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y) and Space-to-pan when focus is in the editor.
  root.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    const target = event.composedPath()[0] ?? null;
    if (keyEvent.key === ' ' && !keyEvent.repeat && !keyEvent.defaultPrevented && !isEditableTarget(target) &&
      !(target instanceof HTMLButtonElement || target instanceof HTMLSelectElement)) {
      if (active && zoom.value !== 'fit') {
        keyEvent.preventDefault();
        spaceHeld = true;
        stage.setAttribute('data-pan-ready', '');
      }
      return;
    }
    if (keyEvent.defaultPrevented || keyEvent.isComposing || keyEvent.altKey || !(keyEvent.metaKey || keyEvent.ctrlKey)) return;
    if (isEditableTarget(target)) return;
    const lower = keyEvent.key.toLowerCase();
    if (lower === 'z') {
      if (!active) return;
      keyEvent.preventDefault();
      history(keyEvent.shiftKey ? 'redo' : 'undo');
    } else if (lower === 'y' && !keyEvent.shiftKey && keyEvent.ctrlKey) {
      if (!active) return;
      keyEvent.preventDefault();
      history('redo');
    }
  }, listen);
  window.addEventListener('keyup', event => {
    if (event.key === ' ' && spaceHeld) {
      spaceHeld = false;
      stage.removeAttribute('data-pan-ready');
    }
  }, listen);
  // macOS WebKit can leave a dragged native range unfocused. Route Escape only
  // to the editor that owns the pointer, even when key focus remains in the host.
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && adjustmentPointer && !keyHandled(event)) {
      handleKey(event);
      finishAdjustment(false);
    }
  }, listen);
  // In Crop, Enter centers an applied crop the view has not caught up with, from anywhere but a
  // form control. It runs first so the canvas's text-editing Enter does not take it.
  root.addEventListener('keydown', event => {
    const { key, defaultPrevented, isComposing } = event as KeyboardEvent;
    const target = event.composedPath()[0];
    if (key !== 'Enter' || defaultPrevented || isComposing || !cropOffCenter()) return;
    if (target instanceof Element && target.closest('input, select, textarea, button, [contenteditable]')) return;
    event.preventDefault();
    centerCrop();
  }, { ...listen, capture: true });
  root.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key !== 'Escape' || keyHandled(keyEvent)) return;
    const target = event.composedPath()[0];
    if (adjusting) {
      handleKey(keyEvent);
      finishAdjustment(false);
    } else if (crop.cancelGesture()) {
      handleKey(keyEvent);
    } else if (target instanceof HTMLInputElement && target.dataset.cropField) {
      handleKey(keyEvent);
      target.value = String(crop.rect?.[target.dataset.cropField as keyof Rect] ?? '');
    } else if (activeTool === 'resize' && active) {
      handleKey(keyEvent);
      outputSize.update(active.editor.state.document.source.id, planImageTransform(active.editor.state.document).outputSize, true);
    }
  }, listen);
  for (const field of cropFields) field.addEventListener('change', () => {
    const key = field.dataset.cropField as keyof Rect;
    const requested = field.valueAsNumber;
    try { crop.setRect({ [key]: requested }); }
    catch (error) { field.value = String(crop.rect?.[key] ?? ''); report(error); return; }
    // A value past the image's edge is limited to it; say so rather than silently changing the field.
    const applied = crop.rect?.[key];
    if (applied !== undefined && applied !== Math.round(requested)) {
      const limited = { x: t.cropXLimited, y: t.cropYLimited, width: t.cropWidthLimited, height: t.cropHeightLimited }[key];
      status(format(limited, { value: applied }));
    }
  }, listen);
  function removeSelected(): void {
    const id = remove.dataset.annotationId;
    command(({ editor, drawing }) => {
      drawing?.setTool(null);
      if (id && id === editor.state.selectedAnnotationId) editor.removeAnnotation(id);
    });
    canvas.focus({ preventScroll: true });
  }
  remove.addEventListener('click', removeSelected, listen);
  cropCenter.addEventListener('click', () => { centerCrop(); canvas.focus({ preventScroll: true }); }, listen);
  // A gesture can end without changing the frame; show its actions again either way.
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'keyup', 'blur']) cropOverlay.addEventListener(type, () => placeCropCenter(), listen);
  const annotationKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (active?.editor.state.selectedAnnotationId) { event.preventDefault(); removeSelected(); }
    } else if (event.target === canvas && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      command(({ editor, drawing }) => {
        drawing?.setTool(null);
        const { annotations } = editor.state.document;
        if (!annotations.length) return;
        const current = annotations.findIndex(node => node.id === editor.state.selectedAnnotationId);
        let index = current;
        if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = annotations.length - 1;
        else if (event.key === 'ArrowRight') index = current + 1;
        else index = current < 0 ? annotations.length - 1 : current - 1;
        editor.selectAnnotation(annotations[(index + annotations.length) % annotations.length]!.id);
      });
    }
  };
  canvas.addEventListener('keydown', annotationKey, listen);
  remove.addEventListener('keydown', annotationKey, listen);
  zoom.addEventListener('change', () => refreshViewport(), listen);
  for (const button of zoomButtons) button.addEventListener('click', () => {
    const next = button.dataset.zoomStep === '1'
      ? zoomLevels.find(value => value > previewScale + 1e-6)
      : [...zoomLevels].reverse().find(value => value < previewScale - 1e-6);
    if (next === undefined) return;
    zoom.value = String(next);
    refreshViewport();
  }, listen);
  exportButton.addEventListener('click', () => { void exportPng(); }, listen);
  canvas.addEventListener('pointerdown', () => { canvas.focus({ preventScroll: true }); }, { ...listen, capture: true });
  // Keep Escape inside this editor even when an SVG gesture starts from host focus.
  // Focus before gesture handlers run: blurring a crop field can commit its draft.
  selection.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }), { ...listen, capture: true });
  cropOverlay.addEventListener('pointerdown', () => cropOverlay.focus({ preventScroll: true }), { ...listen, capture: true });
  window.addEventListener('resize', () => refreshViewport(), listen);
  if (cropOnly) {
    // Without annotations the image itself takes no input; the crop frame does.
    canvas.tabIndex = -1;
    canvas.setAttribute('aria-label', t.cropPreview);
    canvas.removeAttribute('aria-describedby');
  }
  if (onClose) {
    const close = element<HTMLButtonElement>('[data-close]');
    close.hidden = false;
    close.addEventListener('click', () => onClose(), listen);
    element('.open-button').hidden = true;
    element('.empty-preview span').hidden = true;
  }
  watchDensity();
  const observer = new ResizeObserver(() => refreshViewport());
  observer.observe(stage);
  syncControls();

  function destroy(): void {
    if (disposed) return;
    disposed = true;
    if (selectionFrame !== null) cancelAnimationFrame(selectionFrame);
    if (overflowFrame !== null) cancelAnimationFrame(overflowFrame);
    stopViewportMotion();
    if (thumbnailFrame !== null) cancelAnimationFrame(thumbnailFrame);
    endPan();
    ++loadVersion;
    events.abort();
    observer.disconnect();
    crop.dispose();
    outputSize.dispose();
    if (active) retire(active);
    active = null;
    root.replaceChildren();
    host.remove();
  }

  return Object.freeze({ loadImage: openImage, destroy });
}
