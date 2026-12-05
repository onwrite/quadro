import { createImageDocument, identityMatrix, planImageTransform } from '@onwrite/quadro-core';
import type { AffineMatrix, Annotation, ImageDocument, ImageFilterName, Rect, Size } from '@onwrite/quadro-core';
import { bindAnnotationPointerEvents, createEditorController, measureAnnotationText } from '@onwrite/quadro-browser';
import type { AnnotationPointerBinding, EditorController } from '@onwrite/quadro-browser';
import { createSelectionOverlay, positionSelectionDelete } from './selection.js';
import { bindAnnotationHandles } from './handles.js';
import { bindShapeDrawing } from './drawing.js';
import { createCropOverlay } from './crop.js';
import { bindOutputSize } from './output-size.js';
import { bindAnnotationControls } from './annotation-controls.js';
import { bindInlineText } from './inline-text.js';
import { view } from './view.js';
import { styles } from './style.js';

export interface ImageEditorExport {
  readonly blob: Blob;
  readonly filename: string;
}

/** Desktop layouts: `panel` puts the tools and their controls in one panel beside the image; `stage` puts
 * the tools in a column on the left and the active tool's controls in a strip under the image. */
export type ImageEditorLayout = 'panel' | 'stage';

export interface ImageEditorOptions {
  /** Receives each completed PNG. The host owns saving or uploading the blob. */
  readonly onExport: (result: ImageEditorExport) => void | Promise<void>;
  /** The layout for containers 900px and wider; narrower containers use compact layouts. Defaults to `panel`. */
  readonly layout?: ImageEditorLayout;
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
  pointers: AnnotationPointerBinding | null;
  handles: ReturnType<typeof bindAnnotationHandles> | null;
  drawing: ReturnType<typeof bindShapeDrawing> | null;
  annotationControls: ReturnType<typeof bindAnnotationControls> | null;
  inlineText: ReturnType<typeof bindInlineText> | null;
  unsubscribe: () => void;
  exports: number;
  retired: boolean;
}

const annotationLabels: Record<Annotation['type'], string> = {
  rectangle: 'Rectangle',
  line: 'Line',
  text: 'Text',
};

/** Mounts an isolated UI; the browser SDK owns documents, history, and rendering. */
export function mountEditor(container: HTMLElement, options: ImageEditorOptions): ImageEditor {
  if (typeof options?.onExport !== 'function') throw new TypeError('An export callback is required.');
  const onExport = options.onExport;
  const layout = options.layout ?? 'panel';
  if (layout !== 'panel' && layout !== 'stage') throw new TypeError('Layout must be "panel" or "stage".');
  const host = container.ownerDocument.createElement('div');
  host.setAttribute('data-image-editor', '');
  host.setAttribute('data-layout', layout);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${styles}</style>${view}`;
  container.append(host);
  function element<T extends Element = HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (found === null) throw new Error(`Missing editor element: ${selector}`);
    return found;
  }
  const file = element<HTMLInputElement>('[data-file]');
  const canvas = element<HTMLCanvasElement>('[data-preview]');
  const selection = element<SVGSVGElement>('[data-selection]');
  const updateSelection = createSelectionOverlay(selection);
  const stage = element<HTMLElement>('[data-stage]');
  const zoom = element<HTMLSelectElement>('[data-zoom]');
  const undo = element<HTMLButtonElement>('[data-undo]');
  const redo = element<HTMLButtonElement>('[data-redo]');
  const revert = element<HTMLButtonElement>('[data-revert]');
  const rectangle = element<HTMLButtonElement>('[data-rectangle]');
  const line = element<HTMLButtonElement>('[data-line]');
  const text = element<HTMLButtonElement>('[data-text]');
  const remove = element<HTMLButtonElement>('[data-delete]');
  const cropCenter = element<HTMLButtonElement>('[data-crop-center]');
  const cropBar = element('[data-crop-bar]');
  const exportButton = element<HTMLButtonElement>('[data-export]');
  const message = element<HTMLElement>('[data-message]');
  const imageInfo = element<HTMLElement>('[data-image-info]');
  const orientationButtons = root.querySelectorAll<HTMLButtonElement>('[data-orientation]');
  const cropControls = element('[data-crop-controls]');
  const cropArea = element<HTMLButtonElement>('[data-crop-area]');
  const cropFields = root.querySelectorAll<HTMLInputElement>('[data-crop-field]');
  const cropOverlay = element<SVGSVGElement>('[data-crop-overlay]');
  const styleControls = element('[data-style-controls]');
  const styleItem = element<HTMLButtonElement>('[data-annotation-style]');
  const sizeControls = element<HTMLFieldSetElement>('[data-size-controls]');
  const sizeForm = element<HTMLFormElement>('[data-output-size]');
  const sizeArea = element('[data-size-area]');
  const sizeItem = element<HTMLButtonElement>('[data-size-item]');
  const naturalSize = element<HTMLButtonElement>('[data-natural-size]');
  const toolButtons = root.querySelectorAll<HTMLButtonElement>('[data-tool]');
  const panels = root.querySelectorAll<HTMLElement>('[data-panel]');
  const zoomButtons = root.querySelectorAll<HTMLButtonElement>('[data-zoom-step]');
  const zoomLevels = Array.from(zoom.options).slice(1).map(option => Number(option.value));
  const resetAdjustment = element<HTMLButtonElement>('[data-adjustment-reset]');
  /** A slider that edits the document in one undoable gesture: an adjustment or filter strength. */
  interface SliderGesture {
    readonly label: string;
    readonly tool: string;
    readonly slider: HTMLInputElement;
    readonly read: (document: ImageDocument) => number;
    readonly write: (editor: EditorController, value: number) => void;
  }
  const adjustmentControls = ([
    ['brightness', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Saturation'],
    ['exposure', 'Exposure'],
  ] as const).map(([key, label]) => ({
    key,
    label,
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
  const strengthArea = element('[data-strength-area]');
  const strengthItem = element<HTMLButtonElement>('[data-strength-item]');
  const strengthFigure = element('[data-strength-figure]');
  const strengthValue = element('[data-strength-value]');
  const strength: SliderGesture = {
    label: 'Filter strength',
    tool: 'filter',
    slider: element<HTMLInputElement>('[data-strength-slider]'),
    read: document => document.filter?.strength ?? 0,
    write: (editor, value) => {
      const filter = editor.state.document.filter;
      if (filter) editor.updateFilter({ name: filter.name, strength: value });
    },
  };
  const lookButtons = root.querySelectorAll<HTMLButtonElement>('[data-look]');
  const events = new AbortController();
  let active: Session | null = null;
  let viewport: AffineMatrix = identityMatrix();
  let loadVersion = 0;
  let disposed = false;
  let selectionFrame: number | null = null;
  // A new or reverted image starts in Crop, with its frame ready to drag.
  const defaultTool = 'crop';
  let activeTool = defaultTool;
  let selectedAdjustment = adjustmentControls[0]!;
  // The rail item whose slide-out a click, tap or Enter opened: an adjustment's slider,
  // the crop area's fields, the selected object's style or the output size. View state only: the desktop rail keeps that slide-out
  // visible until the pointer or focus moves elsewhere.
  interface SlideOut { readonly button: HTMLButtonElement; readonly panel: HTMLElement }
  const cropSlideOut: SlideOut = { button: cropArea, panel: cropControls };
  const styleSlideOut: SlideOut = { button: styleItem, panel: styleControls };
  const sizeSlideOut: SlideOut = { button: sizeItem, panel: sizeArea };
  const strengthSlideOut: SlideOut = { button: strengthItem, panel: strengthArea };
  // Filter thumbnails redraw only when what they show changes: the image, its geometry or adjustments.
  let thumbnailsKey = '';
  let thumbnailFrame: number | null = null;
  let openSlideOut: SlideOut | null = null;
  let previewScale = 1;
  let previewBounds = { width: 0, height: 0, density: 0 };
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
  }, report, commitCrop);

  // A released frame or an entered field applies the crop at once, as one undo step, then the
  // view centres on it with the rest of the image dimmed around it.
  function commitCrop(sourceRect: Rect, rect: Rect): void {
    if (!active || disposed) return;
    const { editor } = active;
    const document = editor.state.document;
    const before = crop.initial;
    // An explicit output size keeps its scale relative to the natural crop.
    const explicit = document.geometry.outputSize;
    const size = explicit && before ? {
      width: Math.max(1, Math.round(rect.width * explicit.width / before.width)),
      height: Math.max(1, Math.round(rect.height * explicit.height / before.height)),
    } : null;
    try { editor.updateGeometry({ crop: sourceRect, outputSize: size }); }
    catch (error) { report(error); crop.begin(editor.state.document); placeCropCenter(); return; }
    crop.begin(editor.state.document);
    placeCropCenter();
    const output = showOutputSize();
    status(`Crop applied · ${output.width} × ${output.height}. Press Enter or Center crop to center it.`);
  }

  function applyOutputSize(size: Size | null): void {
    command(({ editor }) => {
      const current = planImageTransform(editor.state.document).outputSize;
      // Applying unchanged dimensions should retain automatic sizing and redo history.
      if (size === null || size.width !== current.width || size.height !== current.height) editor.updateGeometry({ outputSize: size });
      const output = planImageTransform(editor.state.document).outputSize;
      outputSize.update(editor.state.document.source.id, output, size === null);
      refreshViewport();
      status(`${size === null ? 'Natural size restored' : 'Output size applied'} · ${output.width} × ${output.height}.`);
    });
  }
  const outputSize = bindOutputSize(sizeForm, applyOutputSize);

  // Leaving Resize, or pressing Done, commits its fields. An invalid draft keeps Resize open; show
  // the fields so the browser can point at the problem.
  function commitOutputSize(): boolean {
    if (activeTool !== 'resize') return true;
    if (!sizeForm.checkValidity()) {
      openSlideOut = sizeSlideOut;
      syncControls();
    }
    return outputSize.commit(true);
  }

  function scheduleSelection(): void {
    if (disposed || selectionFrame !== null) return;
    selectionFrame = requestAnimationFrame(() => {
      selectionFrame = null;
      const state = active?.editor.state;
      const selected = crop.rect || adjusting ? null : state?.selectedAnnotationId ?? null;
      updateSelection(state?.document ?? null, selected, viewport, canvas);
      positionSelectionDelete(remove, state?.document ?? null, selected, viewport, canvas);
    });
  }

  function status(text: string, error = false): void {
    message.textContent = text;
    message.dataset.kind = error ? 'error' : 'info';
  }

  function report(error: unknown): void {
    status(error instanceof Error ? error.message : 'Something went wrong. Please try again.', true);
  }

  function syncZoomButtons(): void {
    for (const button of zoomButtons) {
      const atLimit = button.dataset.zoomStep === '1'
        ? previewScale >= zoomLevels.at(-1)!
        : previewScale <= zoomLevels[0]!;
      button.disabled = active === null || atLimit;
    }
  }

  function hasImageEdits(): boolean {
    const document = active?.editor.state.document;
    if (!document) return false;
    const { source, geometry, adjustments, annotations } = document;
    const { crop, rotation, flipX, flipY, outputSize } = geometry;
    return annotations.length > 0 || rotation !== 0 || flipX || flipY || outputSize !== null ||
      crop.x !== 0 || crop.y !== 0 || crop.width !== source.width || crop.height !== source.height ||
      adjustmentControls.some(control => adjustments[control.key] !== control.neutral) || document.filter !== null;
  }

  // Rewriting an unchanged label replaces its text node, and WebKit then drops a click whose press
  // began on that node, as when a press on Done closes a slide-out. Write only labels that change.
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
    if (sizeControls.disabled && openSlideOut === sizeSlideOut) openSlideOut = null;
    sizeArea.toggleAttribute('data-open', openSlideOut === sizeSlideOut);
    undo.disabled = state === undefined || busy || (!state.canUndo && !adjusting && !editingAnnotation);
    redo.disabled = state === undefined || busy || !!adjusting || editingAnnotation || !state.canRedo;
    // Revert can cancel an unfinished interaction, including invalid field drafts.
    revert.disabled = state === undefined;
    revert.toggleAttribute('data-unchanged', !hasImageEdits());
    rectangle.disabled = line.disabled = text.disabled = state === undefined || busy;
    const drawingTool = active?.drawing?.tool ?? null;
    line.setAttribute('aria-pressed', String(drawingTool === 'line'));
    rectangle.setAttribute('aria-pressed', String(drawingTool === 'rectangle'));
    const annotationHint = element('[data-annotation-hint]');
    setText(annotationHint, drawingTool
      ? `Drag empty image space to draw ${drawingTool === 'line' ? 'lines' : 'rectangles'}. Drag shapes to move. Escape stops drawing.`
      : 'Drag to move. Double-click text to edit. Drag shape handles to reshape.');
    for (const button of orientationButtons) button.disabled = state === undefined || busy;
    cropControls.hidden = !cropping;
    cropControls.toggleAttribute('data-open', openSlideOut === cropSlideOut);
    cropArea.disabled = state === undefined || busy;
    for (const control of adjustmentControls) {
      control.button.disabled = state === undefined || busy;
      control.button.setAttribute('aria-pressed', String(selectedAdjustment === control));
      control.button.toggleAttribute('data-changed', state !== undefined && state.document.adjustments[control.key] !== control.neutral);
      control.panel.dataset.selected = String(selectedAdjustment === control);
      control.panel.toggleAttribute('data-open', openSlideOut === control);
      control.slider.value = String(Math.round((state?.document.adjustments[control.key] ?? control.neutral) * 100));
      const relative = Number(control.slider.value) - control.neutral * 100;
      const displayed = control.key === 'exposure' ? `${(relative / 100).toFixed(2)} EV` : String(relative);
      setText(control.value, `${relative > 0 ? '+' : ''}${displayed}`);
      control.slider.disabled = state === undefined || busy;
      const position = (Number(control.slider.value) - Number(control.slider.min)) / (Number(control.slider.max) - Number(control.slider.min));
      control.slider.style.setProperty('--range-fill', `${position * 100}%`);
      control.slider.setAttribute('aria-valuetext', `${control.value.textContent} ${control.key}`);
      control.reset.disabled = state === undefined || busy || state.document.adjustments[control.key] === control.neutral;
    }
    const filter = state?.document.filter ?? null;
    for (const button of lookButtons) {
      button.disabled = state === undefined || busy;
      button.setAttribute('aria-pressed', String((filter?.name ?? 'original') === button.dataset.look));
    }
    strengthItem.disabled = strength.slider.disabled = state === undefined || busy || filter === null;
    if (strengthItem.disabled && openSlideOut === strengthSlideOut) openSlideOut = null;
    strengthArea.toggleAttribute('data-open', openSlideOut === strengthSlideOut);
    // Without a look there is no strength: the disabled slider rests at zero and shows a dash.
    const percent = filter === null ? 0 : Math.round(filter.strength * 100);
    strength.slider.value = String(percent);
    strength.slider.style.setProperty('--range-fill', `${percent}%`);
    strength.slider.setAttribute('aria-valuetext', filter === null ? 'No look applied' : `${percent}% strength`);
    const strengthText = filter === null ? '—' : `${percent}%`;
    setText(strengthValue, strengthText);
    setText(strengthFigure, strengthText);
    scheduleThumbnails();
    setText(resetAdjustment, `Reset ${selectedAdjustment.key}`);
    resetAdjustment.disabled = state === undefined || busy;
    selection.toggleAttribute('hidden', cropping || adjusting !== null);
    canvas.style.pointerEvents = adjusting ? 'none' : '';
    remove.disabled = !state?.selectedAnnotationId || busy;
    // Style opens the selected object's fields, so it closes once nothing is selected.
    styleItem.disabled = remove.disabled;
    if (styleItem.disabled && openSlideOut === styleSlideOut) openSlideOut = null;
    styleControls.toggleAttribute('data-open', openSlideOut === styleSlideOut);
    // Hide a previous object's action until the next frame positions the new one.
    const selectedId = state?.selectedAnnotationId ?? '';
    if (remove.dataset.annotationId !== selectedId || remove.disabled || cropping || adjusting) remove.hidden = true;
    remove.dataset.annotationId = selectedId;
    exportButton.disabled = state === undefined || busy || (active?.exports ?? 0) > 0;
    setText(exportButton, (active?.exports ?? 0) > 0 ? 'Exporting…' : 'Done');
    zoom.disabled = state === undefined;
    syncZoomButtons();
    element('[data-empty]').hidden = state !== undefined;
    const nodes = state?.document.annotations ?? [];
    const selectedIndex = nodes.findIndex(node => node.id === selectedId);
    const selected = nodes[selectedIndex];
    setText(element('[data-selected-description]'), selected
      ? `${annotationLabels[selected.type]} ${selectedIndex + 1} selected.` : 'No object selected.');
    setText(element('[data-count]'), String(nodes.length));
    // Show one annotation hint: getting started, drawing, or editing.
    element('[data-scene-empty]').hidden = nodes.length > 0 || drawingTool !== null;
    annotationHint.hidden = nodes.length === 0 && drawingTool === null;
    if (state === undefined) setText(imageInfo, 'No image loaded');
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

  // A refit after a crop moves the view smoothly; any new input or layout change ends it at once.
  let viewportMotion: number | null = null;
  // The frame the crop view is centered on. Applying a crop leaves it, so the view stays put
  // until the user centers it; entering Crop or changing orientation centers it.
  let cropFocus: Rect | null = null;
  function stopViewportMotion(): void {
    if (viewportMotion !== null) cancelAnimationFrame(viewportMotion);
    viewportMotion = null;
  }

  function showViewport(next: AffineMatrix): void {
    viewport = next;
    active?.editor.setPreview(canvas, { outputToCanvas: next, uncropped: crop.rect !== null });
    crop.update(next, canvas);
    placeCropCenter();
  }

  // Shows the output dimensions in the top bar and the Resize fields.
  function showOutputSize(): Size {
    const document = active!.editor.state.document;
    const output = planImageTransform(document).outputSize;
    outputSize.update(document.source.id, output);
    imageInfo.textContent = `${active!.name} · ${output.width} × ${output.height}`;
    return output;
  }

  function cropOffCenter(): boolean {
    const frame = crop.initial;
    return !!frame && !!cropFocus && (frame.x !== cropFocus.x || frame.y !== cropFocus.y ||
      frame.width !== cropFocus.width || frame.height !== cropFocus.height);
  }

  // Rotate and flip ride with the crop frame: centered under it, or above it when there is no room
  // below, or inside its bottom edge when there is room for neither. Hidden while the frame moves.
  function placeCropBar(): void {
    const frame = crop.rect;
    const box = canvas.getBoundingClientRect();
    const show = !!frame && viewportMotion === null && !cropOverlay.hasAttribute('data-dragging') && box.width > 0 && canvas.width > 0;
    cropBar.hidden = !show;
    if (!show || !frame) return;
    const scaleX = box.width / canvas.width; const scaleY = box.height / canvas.height;
    const left = (viewport.a * frame.x + viewport.e) * scaleX;
    const right = (viewport.a * (frame.x + frame.width) + viewport.e) * scaleX;
    const top = (viewport.d * frame.y + viewport.f) * scaleY;
    const bottom = (viewport.d * (frame.y + frame.height) + viewport.f) * scaleY;
    const height = cropBar.offsetHeight; const gap = 12;
    let y = bottom + gap;
    if (y + height > box.height - 8) y = top - gap - height >= 8 ? top - gap - height : bottom - gap - height;
    const x = Math.min(Math.max((left + right) / 2, cropBar.offsetWidth / 2 + 8), box.width - cropBar.offsetWidth / 2 - 8);
    cropBar.style.left = `${x}px`;
    cropBar.style.top = `${y}px`;
  }

  // The button sits at the center of the applied frame, hidden while it is dragged or moving.
  function placeCropCenter(): void {
    placeCropBar();
    const frame = crop.rect;
    const show = !!frame && cropOffCenter() && viewportMotion === null && !cropOverlay.hasAttribute('data-dragging');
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
    refreshViewport(true);
    status('Crop centered.');
  }

  // Begins or resyncs the crop frame; a new orientation or visit centers the view on it.
  function beginCrop(refocus: boolean): void {
    if (!active) return;
    crop.begin(active.editor.state.document);
    if (refocus || !cropFocus) cropFocus = crop.initial;
  }

  function moveViewport(from: AffineMatrix, to: AffineMatrix): void {
    const start = performance.now();
    const step = (time: number): void => {
      const t = Math.min(1, Math.max(0, (time - start) / 180));
      const k = 1 - (1 - t) ** 3;
      const mix = (key: keyof AffineMatrix): number => from[key] + (to[key] - from[key]) * k;
      showViewport({ a: mix('a'), b: 0, c: 0, d: mix('d'), e: mix('e'), f: mix('f') });
      viewportMotion = t < 1 ? requestAnimationFrame(step) : null;
      if (t >= 1) placeCropCenter();
    };
    viewportMotion = requestAnimationFrame(step);
  }

  function refreshViewport(animate = false): void {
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
    const scale = zoom.value === 'fit' ? Math.min(Math.max(1, width - 16) / focus.width, Math.max(1, height - 16) / focus.height, 1) : Number(zoom.value);
    previewScale = scale;
    syncZoomButtons();
    zoom.options[0]!.textContent = zoom.value === 'fit' ? `${Math.round(scale * 100)}%` : 'Fit';
    // CSS pixels and backing pixels can differ, including from rounded DPR sizes.
    const scaleX = scale * bitmapWidth / width;
    const scaleY = scale * bitmapHeight / height;
    const next = {
      a: scaleX, b: 0, c: 0, d: scaleY,
      e: bitmapWidth / 2 - (focus.x + focus.width / 2) * scaleX,
      f: bitmapHeight / 2 - (focus.y + focus.height / 2) * scaleY,
    };
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (animate && !resized && !reduceMotion) moveViewport(viewport, next);
    else showViewport(next);
    placeCropCenter();
    active.inlineText?.sync();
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
    if (active === session) { crop.end(); finishAdjustment(false); }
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
    status(`Opening ${name}…`);
    let bitmap: ImageBitmap | undefined;
    let next: Session | undefined;
    try {
      bitmap = await createImageBitmap(source);
      if (disposed || version !== loadVersion) {
        bitmap.close();
        return;
      }
      const editor = createEditorController(createImageDocument({ id: crypto.randomUUID(), width: bitmap.width, height: bitmap.height }), bitmap, {
        onError: (error) => { if (active === next) report(error); },
      });
      next = { editor, bitmap, name, pointers: null, handles: null, drawing: null, annotationControls: null, inlineText: null, unsubscribe: () => {}, exports: 0, retired: false };
      if (active) retire(active);
      active = next;
      activeTool = defaultTool;
      selectedAdjustment = adjustmentControls[0]!;
      openSlideOut = null;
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
        status(tool ? `Drag empty image space to draw a ${tool}, or drag annotations to move them. Escape stops drawing.` : 'Drawing tool off. Drag annotations to move them.');
      });
      const drawing = next.drawing;
      next.annotationControls = bindAnnotationControls(element('[data-panel="annotate"]'), editor, report,
        (tool, change) => drawing.setStyle(tool, change));
      next.inlineText = bindInlineText(element('[data-inline-text-layer]'), canvas, editor, () => viewport,
        next.annotationControls, report);
      cropFocus = null;
      if (activeTool === 'crop') beginCrop(true);
      refreshViewport();
      syncControls();
      status(`Opened ${name}. Choose a tool to start editing.`);
    } catch (error) {
      if (next) {
        retire(next);
        if (active === next) active = null;
      } else bitmap?.close();
      if (!disposed && version === loadVersion) {
        syncControls();
        status(`Could not open ${name}. ${error instanceof Error ? error.message : 'Choose another image.'}`, true);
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
        status(`${control.label} ${commit ? 'applied' : 'canceled'}.`);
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
      const bounds = measureAnnotationText('Your text', fontSize);
      const id = crypto.randomUUID();
      editor.addAnnotation({
        id, transform: identityMatrix(), opacity: 1,
        type: 'text', text: 'Your text', fontSize,
        position: { x: (width - bounds.width) / 2 - bounds.x, y: (height - bounds.height) / 2 - bounds.y },
        fill: { r: 255, g: 255, b: 255, a: 1 },
      });
      editor.selectAnnotation(id);
      inlineText?.start();
      status('Type on the image. Enter keeps your text; Escape cancels typing. Drag text to move it.');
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
        status(`Rotated image ${action} 90°.`);
      } else if (action === 'horizontal' || action === 'vertical') {
        // Core flips precede rotation; the UI flips along the displayed axes.
        const axis = (action === 'horizontal') !== (turns % 2 !== 0) ? 'flipX' : 'flipY';
        editor.updateGeometry({ [axis]: !geometry[axis] });
        status(`Flipped image ${action === 'horizontal' ? 'horizontally' : 'vertically'}.`);
      }
      if (activeTool === 'crop') beginCrop(true);
      refreshViewport();
    });
  }

  async function exportPng(): Promise<void> {
    if (!active || disposed || active.exports > 0) return;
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
      if (active === session) status(`PNG exported · ${output.width} × ${output.height}.`);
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
    command(({ drawing }) => {
      drawing?.setTool(null);
      activeTool = button.dataset.tool!;
      for (const menu of root.querySelectorAll<HTMLDetailsElement>('details')) menu.open = false;
      if (activeTool === 'crop') {
        beginCrop(true);
        status('Drag the crop frame or its corners. Releasing applies the crop.');
        refreshViewport();
      }
      syncControls();
    });
  }, listen);
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = ''; // Selecting the same file again should reopen it.
    // Native file errors are shown in the editor; API callers receive the rejection.
    if (chosen) void openImage(chosen).catch(() => {});
  }, listen);
  for (const [button, tool] of [[rectangle, 'rectangle'], [line, 'line']] as const) {
    button.addEventListener('click', () => {
      const selected = active?.drawing?.tool ?? null;
      command(({ drawing }) => {
        activeTool = 'annotate';
        drawing?.setTool(selected === tool ? null : tool);
        syncControls();
      });
    }, listen);
  }
  text.addEventListener('click', addText, listen);
  function history(direction: 'undo' | 'redo'): void {
    command(({ editor }) => {
      const before = editor.state.document.geometry;
      editor[direction]();
      const after = editor.state.document.geometry;
      // The view keeps its place unless the orientation, and so the crop view's space, changed.
      if (activeTool === 'crop') beginCrop(before.rotation !== after.rotation || before.flipX !== after.flipX || before.flipY !== after.flipY);
      refreshViewport();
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
      active.editor.revert();
      activeTool = defaultTool;
      cropFocus = null;
      if (activeTool === 'crop') beginCrop(true);
      selectedAdjustment = adjustmentControls[0]!;
      openSlideOut = null;
      zoom.value = 'fit';
      const source = active.editor.state.document.source;
      outputSize.update(source.id, source, true);
      element<HTMLInputElement>('[data-aspect-lock]').checked = true;
      for (const menu of root.querySelectorAll<HTMLDetailsElement>('details')) menu.open = false;
      refreshViewport();
      syncControls();
      status('All changes reverted. Undo restores your previous edits.');
    } catch (error) { report(error); }
  }, listen);
  for (const button of orientationButtons) button.addEventListener('click', () => orient(button.dataset.orientation!), listen);
  for (const control of adjustmentControls) {
    control.reset.addEventListener('click', () => {
      command(({ editor }) => editor.updateAdjustments({ [control.key]: control.neutral }));
      control.slider.focus({ preventScroll: true });
    }, listen);
    control.slider.addEventListener('focus', () => {
      selectedAdjustment = control;
      syncControls();
    }, listen);
    control.button.addEventListener('click', () => command(() => {
      activeTool = 'finetune';
      selectedAdjustment = control;
      openSlideOut = control;
      syncControls();
      control.slider.focus({ preventScroll: true });
    }), listen);
    bindSlider(control);
  }
  bindSlider(strength);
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
    const label = button.textContent!.trim();
    // A new look keeps the current strength, so trying looks compares like with like. A look at
    // 0% shows nothing, so the next one starts at full strength instead. As a one-step transaction it
    // previews at display resolution first, as slider changes do, then refines from the original.
    editor.beginTransaction();
    try { editor.updateFilter(look === 'original' ? null : { name: look as ImageFilterName, strength: editor.state.document.filter?.strength || 1 }); }
    catch (error) { editor.cancelTransaction(); throw error; }
    editor.commitTransaction();
    status(look === 'original' ? 'Filter removed.' : `${label} filter applied.`);
  }), listen);
  strengthItem.addEventListener('click', () => {
    openSlideOut = strengthSlideOut;
    syncControls();
    strength.slider.focus({ preventScroll: true });
  }, listen);
  // Opening the fields changes no document state, so the crop in progress stays open.
  cropArea.addEventListener('click', () => {
    openSlideOut = cropSlideOut;
    syncControls();
    cropFields[0]?.focus({ preventScroll: true });
  }, listen);
  styleItem.addEventListener('click', () => {
    openSlideOut = styleSlideOut;
    syncControls();
    styleControls.querySelector<HTMLElement>('fieldset:not([hidden]) :is(input, select, button):enabled')?.focus({ preventScroll: true });
  }, listen);
  sizeItem.addEventListener('click', () => {
    openSlideOut = sizeSlideOut;
    syncControls();
    element<HTMLInputElement>('[data-output-width]').focus({ preventScroll: true });
  }, listen);
  naturalSize.addEventListener('click', () => applyOutputSize(null), listen);
  // An opened slide-out closes once the pointer or focus moves outside it and its item.
  const closeSlideOut = (event: Event): void => {
    if (!openSlideOut) return;
    const path = event.composedPath();
    if (path.includes(openSlideOut.panel) || path.includes(openSlideOut.button)) return;
    openSlideOut = null;
    syncControls();
  };
  window.addEventListener('pointerdown', closeSlideOut, { ...listen, capture: true });
  // Focus moving within the editor never leaves its shadow root, so the root hears that; the window
  // hears focus leaving the editor.
  root.addEventListener('focusin', closeSlideOut, { ...listen, capture: true });
  window.addEventListener('focusin', closeSlideOut, { ...listen, capture: true });
  resetAdjustment.addEventListener('click', () => {
    command(({ editor }) => editor.updateAdjustments({ [selectedAdjustment.key]: selectedAdjustment.neutral }));
    const menu = resetAdjustment.closest('details')!;
    menu.open = false;
    menu.querySelector('summary')!.focus({ preventScroll: true });
  }, listen);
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
  window.addEventListener('blur', () => finishAdjustment(false), listen);
  // macOS WebKit can leave a dragged native range unfocused. Route Escape only
  // to the editor that owns the pointer, even when key focus remains in the host.
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && adjustmentPointer && !event.defaultPrevented) {
      event.preventDefault();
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
    const { key, defaultPrevented } = event as KeyboardEvent;
    if (key === 'Escape' && adjusting && !defaultPrevented) {
      event.preventDefault();
      finishAdjustment(false);
    } else if (key === 'Escape' && openSlideOut && !defaultPrevented && event.composedPath().includes(openSlideOut.panel)) {
      // Escape returns from an opened slide-out to its item, discarding an unsent crop or size draft.
      event.preventDefault();
      const field = event.composedPath()[0];
      if (field instanceof HTMLInputElement && field.dataset.cropField) field.value = String(crop.rect?.[field.dataset.cropField as keyof Rect] ?? '');
      if (openSlideOut === sizeSlideOut && active) outputSize.update(active.editor.state.document.source.id, planImageTransform(active.editor.state.document).outputSize, true);
      const { button } = openSlideOut;
      openSlideOut = null;
      syncControls();
      button.focus({ preventScroll: true });
    } else if (key === 'Escape' && !defaultPrevented && crop.cancelGesture()) {
      event.preventDefault();
    } else if (key === 'Escape' && activeTool === 'resize' && active && !defaultPrevented) {
      event.preventDefault();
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
      status(`Crop ${key === 'x' || key === 'y' ? key.toUpperCase() : key} limited to ${applied} by the image's edge.`);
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
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) cropOverlay.addEventListener(type, () => placeCropCenter(), listen);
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
  watchDensity();
  const observer = new ResizeObserver(() => refreshViewport());
  observer.observe(stage);
  syncControls();

  function destroy(): void {
    if (disposed) return;
    disposed = true;
    if (selectionFrame !== null) cancelAnimationFrame(selectionFrame);
    stopViewportMotion();
    if (thumbnailFrame !== null) cancelAnimationFrame(thumbnailFrame);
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
