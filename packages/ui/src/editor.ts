import { createImageDocument, identityMatrix, planImageTransform } from '@image-editor/core';
import type { AffineMatrix, Annotation, Rect } from '@image-editor/core';
import { bindAnnotationPointerEvents, createEditorController } from '@image-editor/browser';
import type { AnnotationPointerBinding, EditorController } from '@image-editor/browser';
import { createSelectionOverlay } from './selection.js';
import { bindRectangleResize } from './resize.js';
import { createCropOverlay } from './crop.js';
import { bindOutputSize } from './output-size.js';
import { view } from './view.js';
import { styles } from './style.js';

export interface ImageEditorExport {
  readonly blob: Blob;
  readonly filename: string;
}

export interface ImageEditorOptions {
  /** Receives each completed PNG. The host owns saving or uploading the blob. */
  readonly onExport: (result: ImageEditorExport) => void | Promise<void>;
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
  resize: ReturnType<typeof bindRectangleResize> | null;
  unsubscribe: () => void;
  exports: number;
  retired: boolean;
}

/** Mounts an isolated UI; the browser SDK owns documents, history, and rendering. */
export function mountEditor(container: HTMLElement, options: ImageEditorOptions): ImageEditor {
  if (typeof options?.onExport !== 'function') throw new TypeError('An export callback is required.');
  const onExport = options.onExport;
  const host = container.ownerDocument.createElement('div');
  host.setAttribute('data-image-editor', '');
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
  const annotations = element<HTMLSelectElement>('[data-annotations]');
  const undo = element<HTMLButtonElement>('[data-undo]');
  const redo = element<HTMLButtonElement>('[data-redo]');
  const rectangle = element<HTMLButtonElement>('[data-rectangle]');
  const line = element<HTMLButtonElement>('[data-line]');
  const remove = element<HTMLButtonElement>('[data-delete]');
  const exportButton = element<HTMLButtonElement>('[data-export]');
  const message = element<HTMLElement>('[data-message]');
  const imageInfo = element<HTMLElement>('[data-image-info]');
  const orientationButtons = root.querySelectorAll<HTMLButtonElement>('[data-orientation]');
  const cropButton = element<HTMLButtonElement>('[data-crop]');
  const cropControls = element('[data-crop-controls]');
  const cropFields = root.querySelectorAll<HTMLInputElement>('[data-crop-field]');
  const cropOverlay = element<SVGSVGElement>('[data-crop-overlay]');
  const sizeControls = element<HTMLFieldSetElement>('[data-size-controls]');
  const adjustmentControls = ([
    ['brightness', 'Brightness'], ['contrast', 'Contrast'], ['saturation', 'Saturation'],
  ] as const).map(([key, label]) => ({
    key,
    label,
    button: element<HTMLButtonElement>(`[data-${key}]`),
    panel: element(`[data-${key}-controls]`),
    slider: element<HTMLInputElement>(`[data-${key}-slider]`),
    value: element(`[data-${key}-value]`),
  }));
  const events = new AbortController();
  let active: Session | null = null;
  let viewport: AffineMatrix = identityMatrix();
  let loadVersion = 0;
  let disposed = false;
  let selectionFrame: number | null = null;
  let adjusting: (typeof adjustmentControls)[number] | null = null;
  const crop = createCropOverlay(cropOverlay, (rect) => {
    if (disposed) return;
    const bounds = rect && active ? planImageTransform(active.editor.state.document).outputSize : null;
    for (const field of cropFields) {
      const key = field.dataset.cropField as keyof Rect;
      field.value = rect ? String(rect[key]) : '';
      if (rect && bounds) {
        field.max = String(key === 'x' ? bounds.width - rect.width : key === 'y' ? bounds.height - rect.height : key === 'width' ? bounds.width - rect.x : bounds.height - rect.y);
      }
    }
    syncControls();
    if (!rect) {
      status('Crop canceled.');
      cropButton.focus({ preventScroll: true });
    }
  }, report);
  const outputSize = bindOutputSize(element<HTMLFormElement>('[data-output-size]'), (size) => command(({ editor }) => {
    const current = planImageTransform(editor.state.document).outputSize;
    // Applying unchanged dimensions should retain automatic sizing and redo history.
    if (size === null || size.width !== current.width || size.height !== current.height) editor.updateGeometry({ outputSize: size });
    const output = planImageTransform(editor.state.document).outputSize;
    outputSize.update(editor.state.document.source.id, output, true);
    refreshViewport();
    status(`${size === null ? 'Natural size restored' : 'Output size applied'} · ${output.width} × ${output.height}.`);
  }));

  function scheduleSelection(): void {
    if (disposed || selectionFrame !== null) return;
    selectionFrame = requestAnimationFrame(() => {
      selectionFrame = null;
      const state = active?.editor.state;
      updateSelection(state?.document ?? null, crop.rect || adjusting ? null : state?.selectedAnnotationId ?? null, viewport, canvas);
    });
  }

  function status(text: string, error = false): void {
    message.textContent = text;
    message.dataset.kind = error ? 'error' : 'info';
  }

  function report(error: unknown): void {
    status(error instanceof Error ? error.message : 'Something went wrong. Please try again.', true);
  }

  function syncControls(): void {
    const state = active?.editor.state;
    const cropping = crop.rect !== null;
    const busy = (state?.isTransactionActive ?? false) || cropping;
    sizeControls.disabled = state === undefined || busy;
    undo.disabled = !state?.canUndo || cropping;
    redo.disabled = !state?.canRedo || cropping;
    rectangle.disabled = line.disabled = annotations.disabled = state === undefined || busy;
    for (const button of orientationButtons) button.disabled = state === undefined || busy;
    cropButton.disabled = state === undefined || busy;
    cropButton.setAttribute('aria-expanded', String(cropping));
    cropControls.hidden = !cropping;
    for (const control of adjustmentControls) {
      control.button.disabled = state === undefined || busy;
      control.button.setAttribute('aria-expanded', String(adjusting === control));
      control.panel.hidden = adjusting !== control;
      control.slider.value = String(Math.round((state?.document.adjustments[control.key] ?? 1) * 100));
      control.value.textContent = `${control.slider.value}%`;
    }
    selection.toggleAttribute('hidden', cropping || adjusting !== null);
    canvas.style.pointerEvents = adjusting ? 'none' : '';
    remove.disabled = !state?.selectedAnnotationId || busy;
    exportButton.disabled = state === undefined || busy || (active?.exports ?? 0) > 0;
    exportButton.textContent = (active?.exports ?? 0) > 0 ? 'Exporting…' : 'Export PNG ↗';
    zoom.disabled = state === undefined;
    element('[data-empty]').hidden = state !== undefined;
    const nodes = state?.document.annotations ?? [];
    // Retain the native list and its focus while a drag publishes document drafts.
    if (annotations.options.length !== nodes.length || nodes.some((node, index) => annotations.options[index]?.value !== node.id)) {
      annotations.replaceChildren(...nodes.map((node, index) => new Option(`${node.type === 'rectangle' ? 'Rectangle' : 'Line'} ${index + 1}`, node.id)));
    }
    annotations.value = state?.selectedAnnotationId ?? '';
    element('[data-count]').textContent = String(nodes.length);
    element('[data-scene-empty]').hidden = nodes.length > 0;
    if (state === undefined) imageInfo.textContent = 'No image loaded';
    scheduleSelection();
  }

  function refreshViewport(): void {
    if (active === null || disposed) return;
    active.pointers?.cancel();
    active.resize?.cancel();
    const output = planImageTransform(active.editor.state.document).outputSize;
    outputSize.update(active.editor.state.document.source.id, output);
    imageInfo.textContent = `${active.name} · ${output.width} × ${output.height}`;
    const { width, height } = stage.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const density = window.devicePixelRatio || 1;
    const bitmapWidth = Math.max(1, Math.round(width * density));
    const bitmapHeight = Math.max(1, Math.round(height * density));
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    const scale = zoom.value === 'fit' ? Math.min(Math.max(1, width - 48) / output.width, Math.max(1, height - 48) / output.height, 1) : Number(zoom.value);
    // CSS pixels and backing pixels can differ, including from rounded DPR sizes.
    viewport = {
      a: scale * bitmapWidth / width, b: 0, c: 0, d: scale * bitmapHeight / height,
      e: (bitmapWidth - output.width * scale * bitmapWidth / width) / 2,
      f: (bitmapHeight - output.height * scale * bitmapHeight / height) / 2,
    };
    active.editor.setPreview(canvas, { outputToCanvas: viewport });
    crop.update(viewport, canvas);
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
    session.unsubscribe();
    session.resize?.dispose();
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
      next = { editor, bitmap, name, pointers: null, resize: null, unsubscribe: () => {}, exports: 0, retired: false };
      if (active) retire(active);
      active = next;
      zoom.value = 'fit';
      next.pointers = bindAnnotationPointerEvents(canvas, editor, {
        getOutputToCanvas: () => viewport,
        tolerance: 6,
        onError: report,
      });
      next.unsubscribe = editor.subscribe(syncControls);
      next.resize = bindRectangleResize(selection, editor, () => viewport, report);
      refreshViewport();
      syncControls();
      status(`Opened ${name}. Add a rectangle or line to get started.`);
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

  function command(action: (session: Session) => void): void {
    if (active === null || disposed || crop.rect || adjusting) return;
    try {
      active.pointers?.cancel();
      active.resize?.cancel();
      action(active);
    } catch (error) { report(error); }
  }

  function finishAdjustment(commit: boolean): void {
    if (!adjusting || !active) return;
    const control = adjusting;
    adjusting = null;
    try {
      if (commit) active.editor.commitTransaction();
      else active.editor.cancelTransaction();
      if (!disposed) {
        status(`${control.label} ${commit ? 'applied' : 'canceled'}.`);
        control.button.focus({ preventScroll: true });
      }
    } catch (error) { report(error); }
  }

  function updateAdjustment(control: (typeof adjustmentControls)[number], value: number): void {
    if (adjusting !== control || !active || disposed) return;
    try { active.editor.updateAdjustments({ [control.key]: value }); }
    catch (error) { report(error); }
  }

  function add(type: Annotation['type']): void {
    command(({ editor }) => {
      const { width, height } = planImageTransform(editor.state.document).outputSize;
      const common = { id: crypto.randomUUID(), transform: identityMatrix(), opacity: 1 };
      const stroke = { color: { r: 29, g: 224, b: 188, a: 1 }, width: Math.max(1, Math.min(width, height) * 0.008) };
      editor.addAnnotation(type === 'rectangle' ? {
        ...common, type, rect: { x: width * 0.3, y: height * 0.3, width: width * 0.4, height: height * 0.4 },
        fill: { r: 29, g: 224, b: 188, a: 0.18 }, stroke,
      } : {
        ...common, type, start: { x: width * 0.25, y: height * 0.65 }, end: { x: width * 0.75, y: height * 0.35 }, stroke,
      });
      editor.selectAnnotation(common.id);
      status(`Added ${type}. Drag it on the image to move it.`);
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
      refreshViewport();
    });
  }

  async function exportPng(): Promise<void> {
    const session = active;
    if (!session || session.exports > 0 || session.editor.state.isTransactionActive || crop.rect) return;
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
      if (!disposed) syncControls();
    }
  }

  const listen = { signal: events.signal };
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = ''; // Selecting the same file again should reopen it.
    // Native file errors are shown in the editor; API callers receive the rejection.
    if (chosen) void openImage(chosen).catch(() => {});
  }, listen);
  rectangle.addEventListener('click', () => add('rectangle'), listen);
  line.addEventListener('click', () => add('line'), listen);
  undo.addEventListener('click', () => command(({ editor }) => { editor.undo(); refreshViewport(); }), listen);
  redo.addEventListener('click', () => command(({ editor }) => { editor.redo(); refreshViewport(); }), listen);
  for (const button of orientationButtons) button.addEventListener('click', () => orient(button.dataset.orientation!), listen);
  cropButton.addEventListener('click', () => command(({ editor }) => {
    crop.begin(editor.state.document);
    status('Drag the crop corners or move the box. Apply to crop; Escape to cancel.');
    cropFields[0]?.focus({ preventScroll: true });
  }), listen);
  for (const control of adjustmentControls) {
    control.button.addEventListener('click', () => command(({ editor }) => {
      editor.beginTransaction();
      adjusting = control;
      syncControls();
      control.slider.focus({ preventScroll: true });
      status(`Adjust ${control.key}, then Apply. Cancel or Escape restores the previous ${control.key}.`);
    }), listen);
    control.slider.addEventListener('input', () => updateAdjustment(control, control.slider.valueAsNumber / 100), listen);
    element(`[data-${control.key}-apply]`).addEventListener('click', () => finishAdjustment(true), listen);
    element(`[data-${control.key}-cancel]`).addEventListener('click', () => finishAdjustment(false), listen);
    element(`[data-${control.key}-reset]`).addEventListener('click', () => updateAdjustment(control, 1), listen);
  }
  root.addEventListener('keydown', event => {
    const { key, defaultPrevented } = event as KeyboardEvent;
    if (key === 'Escape' && adjusting && !defaultPrevented) {
      event.preventDefault();
      finishAdjustment(false);
    }
  }, listen);
  element('[data-crop-apply]').addEventListener('click', () => {
    const sourceRect = crop.sourceRect;
    if (!active || !sourceRect || disposed) return;
    try {
      const draft = crop.rect!;
      // Cropping removes output pixels while retaining an existing resize scale.
      active.editor.updateGeometry({ crop: sourceRect, outputSize: active.editor.state.document.geometry.outputSize
        ? { width: draft.width, height: draft.height } : null });
      crop.end();
      refreshViewport();
      status('Crop applied. Undo restores the previous image.');
      cropButton.focus({ preventScroll: true });
    } catch (error) { report(error); }
  }, listen);
  element('[data-crop-cancel]').addEventListener('click', () => {
    crop.end();
  }, listen);
  for (const field of cropFields) field.addEventListener('change', () => {
    try { crop.setRect({ [field.dataset.cropField!]: field.valueAsNumber }); }
    catch (error) { field.value = String(crop.rect?.[field.dataset.cropField as keyof Rect] ?? ''); report(error); }
  }, listen);
  remove.addEventListener('click', () => command(({ editor }) => {
    const id = editor.state.selectedAnnotationId;
    if (id) editor.removeAnnotation(id);
  }), listen);
  annotations.addEventListener('change', () => command(({ editor }) => { editor.selectAnnotation(annotations.value || null); }), listen);
  zoom.addEventListener('change', refreshViewport, listen);
  exportButton.addEventListener('click', () => { void exportPng(); }, listen);
  canvas.addEventListener('pointerdown', () => { canvas.focus({ preventScroll: true }); }, listen);
  // Keep Escape inside this editor even when an SVG gesture starts from host focus.
  // Focus before gesture handlers run: blurring a crop field can commit its draft.
  selection.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }), { ...listen, capture: true });
  cropOverlay.addEventListener('pointerdown', () => cropFields[0]?.focus({ preventScroll: true }), { ...listen, capture: true });
  window.addEventListener('resize', refreshViewport, listen);
  watchDensity();
  const observer = new ResizeObserver(refreshViewport);
  observer.observe(stage);
  syncControls();

  function destroy(): void {
    if (disposed) return;
    disposed = true;
    if (selectionFrame !== null) cancelAnimationFrame(selectionFrame);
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
