import { createImageDocument, planImageTransform, updateImageGeometry } from '@onwrite/quadro-core';
import type { Rect, Size } from '@onwrite/quadro-core';
import { createEditorController } from '@onwrite/quadro-browser';
import { bindAnnotate } from './annotate.js';
import { bindCompare } from './compare.js';
import type { EditorContext } from './context.js';
import { bindCropControls } from './crop-controls.js';
import { createCropOverlay } from './crop.js';
import { findElement, findElements, isEditableTarget, setText } from './elements.js';
import { bindImageControls } from './image-controls.js';
import { handleKey, keyHandled } from './keys.js';
import { format } from './labels.js';
import { bindOpenFiles } from './open-files.js';
import { resolveOptions } from './options.js';
import type { ImageEditor, ImageEditorOptions } from './options.js';
import { bindOutputSize, naturalOutputSize } from './output-size.js';
import { bindSession, closeSession, createSession } from './session.js';
import type { Session } from './session.js';
import { styles } from './style.js';
import { view } from './view.js';
import { bindViewport } from './viewport.js';

// A new or reverted image starts in Crop, with its frame ready to drag.
const defaultTool = 'crop';

/** Mounts an isolated UI; the browser SDK owns documents, history, and rendering. */
export function mountEditor(container: HTMLElement, options: ImageEditorOptions): ImageEditor {
  const { onExport, layout, cropOnly, onClose, opensFiles, t, presets } = resolveOptions(options);
  const host = container.ownerDocument.createElement('div');
  host.setAttribute('data-image-editor', '');
  host.setAttribute('data-layout', layout);
  host.toggleAttribute('data-crop-only', cropOnly);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${styles}</style>${view(t, presets)}`;
  container.append(host);

  const elements = findElements(root);
  const { canvas, selection, cropOverlay, resizeBadge } = elements;
  const undo = findElement<HTMLButtonElement>(root, '[data-undo]');
  const redo = findElement<HTMLButtonElement>(root, '[data-redo]');
  const revert = findElement<HTMLButtonElement>(root, '[data-revert]');
  const exportButton = findElement<HTMLButtonElement>(root, '[data-export]');
  const message = findElement(root, '[data-message]');
  const imageName = findElement(root, '[data-image-name]');
  const imageDims = findElement(root, '[data-image-dims]');
  const sizeControls = findElement<HTMLFieldSetElement>(root, '[data-size-controls]');
  const sizeForm = findElement<HTMLFormElement>(root, '[data-output-size]');
  const naturalSize = findElement<HTMLButtonElement>(root, '[data-natural-size]');
  const aspectLock = findElement<HTMLInputElement>(root, '[data-aspect-lock]');
  const emptyPreview = findElement(root, '[data-empty]');
  const toolButtons = root.querySelectorAll<HTMLButtonElement>('[data-tool]');
  const panels = root.querySelectorAll<HTMLElement>('[data-panel]');
  const events = new AbortController();
  const listen = { signal: events.signal };
  let loadVersion = 0;

  const context: EditorContext = {
    root, elements, t, cropOnly, listen,
    session: null,
    tool: defaultTool,
    disposed: false,
    status, report, command, sync,
  };
  // The modules below call each other only from events, once all of them exist.
  const crop = createCropOverlay(cropOverlay, rect => {
    if (context.disposed) return;
    cropControls.showFrame(rect);
    sync();
  }, report, rect => cropControls.commit(rect), () => t.cropInvalid);
  const viewport = bindViewport(context, crop, {
    isComparing: () => compare.active,
    renderCompare: () => compare.render(),
    showOutputSize,
    onResize: () => { if (sliders.dragging) sliders.finish(false); },
    onMove: () => annotate.scheduleSelection(),
    onRefresh: () => {
      imageControls.syncStripFades();
      annotate.scheduleSelection();
    },
  });
  const compare = bindCompare(context, crop, viewport, hasImageEdits);
  const cropControls = bindCropControls(context, crop, viewport, presets, showOutputSize);
  const outputSize = bindOutputSize(sizeForm, applyOutputSize);
  const imageControls = bindImageControls(context, viewport, () => crop.rect !== null);
  const { sliders } = imageControls;
  const annotate = bindAnnotate(context, viewport,
    () => context.tool === 'annotate' && !crop.rect && !sliders.active && !compare.active);
  bindOpenFiles(context, opensFiles, file => openImage(file));

  function status(text: string, error = false): void {
    message.textContent = text;
    message.dataset.kind = error ? 'error' : 'info';
  }

  function report(error: unknown): void {
    status(error instanceof Error ? error.message : t.genericError, true);
  }

  function command(action: (session: Session) => void): void {
    const active = context.session;
    if (active === null || context.disposed) return;
    try {
      compare.end();
      active.pointers?.cancel();
      active.handles?.cancel();
      active.drawing?.cancel();
      active.inlineText?.finish(true);
      active.annotationControls?.finish(true);
      sliders.finish(true);
      crop.cancelGesture();
      action(active);
      if (context.tool !== 'crop') endCrop();
    } catch (error) { report(error); }
  }

  function hasImageEdits(): boolean {
    const document = context.session?.editor.state.document;
    if (!document) return false;
    const { crop, rotation, flipX, flipY, outputSize } = document.geometry;
    const start = cropControls.startingCrop(document.source);
    return document.annotations.length > 0 || rotation !== 0 || flipX || flipY || outputSize !== null ||
      crop.x !== start.x || crop.y !== start.y || crop.width !== start.width || crop.height !== start.height ||
      imageControls.hasEdits(document);
  }

  function sync(): void {
    const { session, tool } = context;
    const state = session?.editor.state;
    const editingAnnotation = session?.annotationControls?.isEditing ?? false;
    const busy = (state?.isTransactionActive ?? false) && !sliders.active && !editingAnnotation;
    const exporting = (session?.exports ?? 0) > 0;
    for (const button of toolButtons) {
      const selected = button.dataset.tool === tool;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = state === undefined || (busy && !selected);
    }
    for (const panel of panels) panel.hidden = panel.dataset.panel !== tool;
    sizeControls.disabled = state === undefined || busy;
    naturalSize.hidden = tool !== 'resize';
    naturalSize.disabled = state === undefined || busy || state.document.geometry.outputSize === null;
    undo.disabled = state === undefined || busy || (!state.canUndo && !sliders.active && !editingAnnotation);
    redo.disabled = state === undefined || busy || sliders.active || editingAnnotation || !state.canRedo;
    const edited = hasImageEdits();
    // Revert can cancel an unfinished interaction, including invalid field drafts.
    revert.disabled = state === undefined;
    revert.toggleAttribute('data-unchanged', !edited);
    compare.sync(edited && !busy);
    cropControls.sync(busy);
    imageControls.sync(busy);
    canvas.style.pointerEvents = sliders.active ? 'none' : '';
    exportButton.disabled = state === undefined || busy || exporting;
    setText(exportButton, exporting ? t.exporting : t.done);
    emptyPreview.hidden = state !== undefined;
    if (state === undefined) {
      setText(imageName, t.noImage);
      setText(imageDims, '');
    }
    syncResizeBadge();
    viewport.sync();
    annotate.sync(busy);
  }

  function syncResizeBadge(): void {
    const document = context.session?.editor.state.document;
    const show = !!document && context.tool === 'resize' && !compare.active && document.geometry.outputSize !== null;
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
    const { editor, name } = context.session!;
    const document = editor.state.document;
    const output = planImageTransform(document).outputSize;
    outputSize.update(document.source.id, output);
    setText(imageName, name);
    setText(imageDims, ` · ${output.width} × ${output.height}`);
    syncResizeBadge();
    return output;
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
      if (changed) viewport.refreshFrom(current, output);
      else viewport.refresh();
      status(format(size === null ? t.naturalSizeRestored : t.outputSizeApplied, output));
    });
  }

  // Leaving Resize, or pressing Done, commits its fields. An invalid draft keeps Resize open.
  function commitOutputSize(): boolean {
    if (context.tool !== 'resize') return true;
    return outputSize.commit(true);
  }

  // Crops are applied as they are made, so leaving Crop only drops the frame and its view.
  function endCrop(): void {
    if (!crop.rect || !context.session) return;
    crop.end();
    viewport.refresh();
  }

  function retire(session: Session): void {
    if (context.session === session) {
      compare.end();
      crop.end();
      sliders.finish(false);
      viewport.clearOverflow();
    }
    closeSession(session);
  }

  // Starts a new or reverted image in Crop, on the first preset, at Fit.
  function resetTools(): void {
    context.tool = defaultTool;
    imageControls.reset();
    cropControls.reset();
    viewport.reset();
  }

  async function openImage(source: Blob | HTMLCanvasElement, name = source instanceof File ? source.name : 'image'): Promise<void> {
    if (context.disposed) throw new Error('Editor has been destroyed.');
    const version = ++loadVersion;
    status(format(t.opening, { name }));
    let bitmap: ImageBitmap | undefined;
    let next: Session | undefined;
    try {
      bitmap = await createImageBitmap(source);
      if (context.disposed || version !== loadVersion) {
        bitmap.close();
        return;
      }
      const opened = createImageDocument({ id: crypto.randomUUID(), width: bitmap.width, height: bitmap.height });
      const editor = createEditorController(updateImageGeometry(opened, { crop: cropControls.startingCrop(opened.source) }), bitmap, {
        onError: (error) => { if (context.session === next) report(error); },
      });
      next = createSession(editor, bitmap, name);
      if (context.session) retire(context.session);
      context.session = next;
      resetTools();
      bindSession(context, next, () => viewport.matrix);
      viewport.beginCrop(true);
      viewport.refresh();
      sync();
      status(format(cropOnly ? t.openedForCrop : t.opened, { name }));
    } catch (error) {
      if (next) {
        retire(next);
        if (context.session === next) context.session = null;
      } else bitmap?.close();
      if (!context.disposed && version === loadVersion) {
        sync();
        status(format(t.openFailed, { name, reason: error instanceof Error ? error.message : t.chooseAnotherImage }), true);
        throw error;
      }
    }
  }

  function selectTool(tool: string): void {
    const active = context.session;
    if (!active || context.disposed || (active.editor.state.isTransactionActive && !sliders.active && !active.annotationControls?.isEditing)) return;
    if (context.tool === tool) return;
    if (!commitOutputSize()) return;
    command(({ editor, drawing, annotationControls }) => {
      const previousTool = context.tool;
      context.tool = tool;
      if (tool === 'annotate') {
        if (editor.state.selectedAnnotationId === null) drawing?.setTool('path');
      } else {
        drawing?.setTool(null);
      }
      if (tool === 'crop') {
        viewport.beginCrop(true);
        status(t.cropHint);
        viewport.refresh();
      } else if (tool === 'resize' || previousTool === 'resize') {
        viewport.refresh(true, 340);
      }
      sync();
      annotationControls?.sync();
    });
  }

  function history(direction: 'undo' | 'redo'): void {
    command(({ editor }) => {
      const before = editor.state.document.geometry;
      const prevOutput = planImageTransform(editor.state.document).outputSize;
      editor[direction]();
      const after = editor.state.document.geometry;
      // The view keeps its place unless the orientation, and so the crop view's space, changed.
      if (context.tool === 'crop') viewport.beginCrop(before.rotation !== after.rotation || before.flipX !== after.flipX || before.flipY !== after.flipY);
      const nextOutput = planImageTransform(editor.state.document).outputSize;
      const resizeChanged = context.tool === 'resize' && (prevOutput.width !== nextOutput.width || prevOutput.height !== nextOutput.height);
      if (resizeChanged) viewport.refreshFrom(prevOutput, nextOutput);
      else viewport.refresh();
    });
  }

  function revertImage(): void {
    const active = context.session;
    if (!active || context.disposed) return;
    try {
      active.pointers?.cancel();
      active.handles?.cancel();
      active.drawing?.setTool(null);
      active.inlineText?.finish(false);
      active.annotationControls?.finish(false);
      sliders.finish(false);
      crop.end();
      const { editor } = active;
      // Back to where the image opened, as one undo step: the original, cropped to a numeric first preset.
      editor.beginTransaction();
      try {
        editor.revert();
        editor.updateGeometry({ crop: cropControls.startingCrop(editor.state.document.source) });
      } catch (error) { editor.cancelTransaction(); throw error; }
      editor.commitTransaction();
      resetTools();
      viewport.beginCrop(true);
      outputSize.update(editor.state.document.source.id, planImageTransform(editor.state.document).outputSize, true);
      aspectLock.checked = true;
      viewport.refresh();
      sync();
      status(t.reverted);
    } catch (error) { report(error); }
  }

  async function exportPng(): Promise<void> {
    const session = context.session;
    if (!session || context.disposed || session.exports > 0) return;
    compare.end();
    if (!commitOutputSize()) return;
    try {
      session.inlineText?.finish(true);
      session.annotationControls?.finish(true);
      session.drawing?.setTool(null);
      sliders.finish(true);
    }
    catch (error) { report(error); return; }
    if (session.exports > 0 || session.editor.state.isTransactionActive) return;
    session.exports++;
    sync();
    try {
      const output = planImageTransform(session.editor.state.document).outputSize;
      const png = await session.editor.exportPng();
      if (context.disposed) return;
      await onExport({ blob: png, filename: `${session.name.replace(/\.[^.]+$/, '') || 'image'}-edited.png` });
      if (context.session === session) status(format(t.exported, output));
    } catch (error) {
      if (!context.disposed && context.session === session) report(error);
    } finally {
      session.exports--;
      if (session.retired && session.exports === 0) session.bitmap.close();
      if (!context.disposed) {
        sync();
      }
    }
  }

  for (const button of toolButtons) button.addEventListener('click', () => selectTool(button.dataset.tool!), listen);
  undo.addEventListener('click', () => history('undo'), listen);
  redo.addEventListener('click', () => history('redo'), listen);
  revert.addEventListener('click', revertImage, listen);
  naturalSize.addEventListener('click', () => applyOutputSize(null), listen);
  exportButton.addEventListener('click', () => { void exportPng(); }, listen);
  window.addEventListener('blur', () => { sliders.finish(false); compare.end(); viewport.release(); }, listen);
  // Undo/Redo shortcuts (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y) when focus is in the editor.
  root.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.defaultPrevented || keyEvent.isComposing || keyEvent.altKey || !(keyEvent.metaKey || keyEvent.ctrlKey)) return;
    if (isEditableTarget(event.composedPath()[0] ?? null)) return;
    const lower = keyEvent.key.toLowerCase();
    if (lower === 'z') {
      if (!context.session) return;
      keyEvent.preventDefault();
      history(keyEvent.shiftKey ? 'redo' : 'undo');
    } else if (lower === 'y' && !keyEvent.shiftKey && keyEvent.ctrlKey) {
      if (!context.session) return;
      keyEvent.preventDefault();
      history('redo');
    }
  }, listen);
  root.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key !== 'Escape' || keyHandled(keyEvent)) return;
    const target = event.composedPath()[0];
    if (sliders.active) {
      handleKey(keyEvent);
      sliders.finish(false);
    } else if (crop.cancelGesture()) {
      handleKey(keyEvent);
    } else if (target instanceof HTMLInputElement && target.dataset.cropField) {
      handleKey(keyEvent);
      target.value = String(crop.rect?.[target.dataset.cropField as keyof Rect] ?? '');
    } else if (context.tool === 'resize' && context.session) {
      handleKey(keyEvent);
      const { document } = context.session.editor.state;
      outputSize.update(document.source.id, planImageTransform(document).outputSize, true);
    }
  }, listen);
  canvas.addEventListener('pointerdown', () => { canvas.focus({ preventScroll: true }); }, { ...listen, capture: true });
  // Keep Escape inside this editor even when an SVG gesture starts from host focus.
  // Focus before gesture handlers run: blurring a crop field can commit its draft.
  selection.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }), { ...listen, capture: true });
  cropOverlay.addEventListener('pointerdown', () => cropOverlay.focus({ preventScroll: true }), { ...listen, capture: true });
  if (cropOnly) {
    // Without annotations the image itself takes no input; the crop frame does.
    canvas.tabIndex = -1;
    canvas.setAttribute('aria-label', t.cropPreview);
    canvas.removeAttribute('aria-describedby');
  }
  if (onClose) {
    const close = findElement<HTMLButtonElement>(root, '[data-close]');
    close.hidden = false;
    close.addEventListener('click', () => onClose(), listen);
    findElement(root, '.open-button').hidden = true;
    findElement(root, '.empty-preview span').hidden = true;
  }
  sync();

  function destroy(): void {
    if (context.disposed) return;
    context.disposed = true;
    annotate.dispose();
    viewport.dispose();
    imageControls.dispose();
    ++loadVersion;
    events.abort();
    crop.dispose();
    outputSize.dispose();
    if (context.session) retire(context.session);
    context.session = null;
    root.replaceChildren();
    host.remove();
  }

  return Object.freeze({ loadImage: openImage, destroy });
}
