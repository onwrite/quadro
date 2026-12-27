import {
  addAnnotation, createImageDocument, createImageHistory, identityMatrix, invertMatrix, planImageTransform, removeAnnotation,
  reorderAnnotation, updateAnnotation, updateImageAdjustments, updateImageBackground, updateImageFilter, updateImageGeometry,
} from '@onwrite/quadro-core';
import type {
  AffineMatrix, Annotation, ImageAdjustments, ImageBackground, ImageDocument, ImageFilter, ImageGeometry, Point,
} from '@onwrite/quadro-core';
import { neutralEdits } from './adjustments.js';
import { hitTestAnnotation } from './hit-test.js';
import type { AnnotationHitTestOptions } from './hit-test.js';
import { createCanvasRenderer, createInteractiveRenderer, presentFrame } from './renderer.js';
import type { CanvasRenderOptions, CanvasTarget } from './renderer.js';
import { createRenderWorker, WorkerUnavailableError } from './render-worker.js';

/** One immutable runtime snapshot for document and interaction subscribers. */
export interface EditorState {
  readonly document: ImageDocument;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Live drafts are visible in document; undo/redo are disabled until resolved. */
  readonly isTransactionActive: boolean;
  /** Runtime selection; cleared when the selected id no longer exists. */
  readonly selectedAnnotationId: string | null;
  readonly isDraggingAnnotation: boolean;
}

/** Preview settings: how to draw, plus what to show. */
export interface PreviewOptions extends CanvasRenderOptions {
  /**
   * Shows the whole image as if uncropped and at natural size, keeping orientation, pixel
   * edits, and annotations anchored to their content. `outputToCanvas` then maps that
   * uncropped output, which leaves out any background. For crop tools that show the frame over the whole image.
   */
  readonly uncropped?: boolean;
}

export interface EditorControllerOptions {
  readonly maxUndoSteps?: number;
  /** Receives preview and subscriber failures. Defaults to browser error reporting. */
  readonly onError?: (error: unknown) => void;
}

export interface EditorController {
  readonly state: EditorState;
  /** Applies one geometry patch as one undo step, or updates an active transaction. */
  readonly updateGeometry: (changes: Partial<ImageGeometry>) => EditorState;
  /** Applies one pixel-adjustment patch, or updates an active transaction. */
  readonly updateAdjustments: (changes: Partial<ImageAdjustments>) => EditorState;
  /** Applies a filter look, or removes it with null, as one undo step or within an active transaction. */
  readonly updateFilter: (filter: ImageFilter | null) => EditorState;
  /** Places the image on a background, or removes it with null, as one undo step or within an active transaction. */
  readonly updateBackground: (background: ImageBackground | null) => EditorState;
  /** Annotation commands commit one step, or update a transaction. Nodes are complete replacements. */
  readonly addAnnotation: (annotation: Annotation) => EditorState;
  readonly updateAnnotation: (annotation: Annotation) => EditorState;
  readonly removeAnnotation: (id: string) => EditorState;
  readonly reorderAnnotation: (id: string, index: number) => EditorState;
  /** Changes runtime selection without changing the document or history. Missing ids throw. */
  readonly selectAnnotation: (id: string | null) => EditorState;
  /** Picks in canvas bitmap coordinates and opens a move transaction; a miss clears selection. */
  readonly beginAnnotationDrag: (point: Point, options?: AnnotationHitTestOptions) => EditorState;
  /** Moves the original node by a canvas-space displacement, using the captured viewport. */
  readonly updateAnnotationDrag: (point: Point) => EditorState;
  /** Begins a group of live edits. Nested transactions throw. */
  readonly beginTransaction: () => EditorState;
  /** Commits the final draft as one undo step. Identical final values add no step. */
  readonly commitTransaction: () => EditorState;
  /** Restores the starting document and preserves its undo/redo stacks. */
  readonly cancelTransaction: () => EditorState;
  readonly undo: () => EditorState;
  readonly redo: () => EditorState;
  /** Restores the unedited source as one undo step, or updates an active transaction. */
  readonly revert: () => EditorState;
  /** Synchronous change notifications; returns an idempotent unsubscribe function. */
  readonly subscribe: (listener: (state: EditorState) => void) => () => void;
  /** Sets/replaces the caller-sized preview and schedules a draw; null detaches it. */
  readonly setPreview: (target: CanvasTarget | null, options?: PreviewOptions) => void;
  /**
   * Draws the current image with another filter look into a small canvas, filling it and centred,
   * for a filter thumbnail. Uses the current geometry and adjustments and leaves out annotations and any background.
   */
  readonly renderFilterThumbnail: (target: CanvasTarget, filter: ImageFilter | null) => void;
  /** Exports the current document independently of pending preview draws. */
  readonly exportPng: () => Promise<Blob>;
  /** Cancels active drafts and pending previews, then releases owned resources. Idempotent. */
  readonly dispose: () => void;
}

function reportUnhandled(error: unknown): void {
  if (typeof globalThis.reportError === 'function') {
    globalThis.reportError(error);
  } else {
    globalThis.setTimeout(() => { throw error; }, 0);
  }
}

/**
 * Coordinates one original image, bounded history, and an optional Canvas preview.
 * Owns its renderer; the caller retains ownership of the bitmap and target canvas.
 * Geometry is validated before committing. Viewport and selection stay outside history.
 */
export function createEditorController(
  document: ImageDocument,
  image: ImageBitmap,
  options: EditorControllerOptions = {},
): EditorController {
  const history = createImageHistory(document, options.maxUndoSteps);
  planImageTransform(history.document);
  if (
    image.width !== history.document.source.width ||
    image.height !== history.document.source.height
  ) {
    throw new RangeError('Document source dimensions must match the original bitmap.');
  }
  const onError = options.onError;
  if (onError !== undefined && typeof onError !== 'function') {
    throw new TypeError('Error handler must be a function.');
  }
  const renderer = createCanvasRenderer(history.document.source.id, image);
  let selectedAnnotationId: string | null = null;
  // Where a transaction's background edits start from, so live values never accumulate rounding.
  let backgroundBase: ImageDocument | null = null;
  let drag: { annotation: Annotation; origin: Point; canvasToOutput: AffineMatrix } | null = null;
  let state: EditorState = snapshot();
  let disposed = false;
  let preview: { target: CanvasTarget; options: CanvasRenderOptions; uncropped: boolean } | null = null;
  // The last uncropped view, reused while the document is unchanged.
  let uncroppedView: { document: ImageDocument; shown: ImageDocument } | null = null;
  let frame: number | null = null;
  let previewRevision = 0;
  let previewDirty = false;
  let processingPreview = false;
  let interactiveAdjustments = false;
  let finalInteractiveDocument: ImageDocument | null = null;
  let adjustmentEpoch = 0;
  let interactiveRenderer: ReturnType<typeof createInteractiveRenderer> | null = null;
  // Thumbnails keep their own small cache so they never evict the preview's.
  let thumbnailRenderer: ReturnType<typeof createInteractiveRenderer> | null = null;
  let background: ReturnType<typeof createRenderWorker> | null = null;
  let workerDisabled = false;
  let exports = 0;
  const listeners = new Set<(state: EditorState) => void>();
  const notifications: EditorState[] = [];
  let notifying = false;

  function snapshot(): EditorState {
    return Object.freeze({
      document: history.document, canUndo: history.canUndo, canRedo: history.canRedo,
      isTransactionActive: history.isTransactionActive,
      selectedAnnotationId, isDraggingAnnotation: drag !== null,
    });
  }

  function assertActive(): void {
    if (disposed) throw new Error('Editor controller has been disposed.');
  }

  function assertNoDrag(): void {
    if (drag !== null) throw new Error('Commit or cancel the annotation drag before other edits or selection changes.');
  }

  function reconcileSelection(document: ImageDocument): void {
    if (selectedAnnotationId !== null && !document.annotations.some((annotation) => annotation.id === selectedAnnotationId)) {
      selectedAnnotationId = null;
    }
  }

  function report(error: unknown): void {
    if (onError === undefined) {
      reportUnhandled(error);
    } else {
      try { onError(error); }
      catch (handlerError) { reportUnhandled(handlerError); }
    }
  }

  function workerFor(document: ImageDocument): ReturnType<typeof createRenderWorker> | null {
    if (workerDisabled || neutralEdits(document.adjustments, document.filter)) return null;
    if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') return null;
    if (!background) {
      try { background = createRenderWorker(document.source.id, image); }
      catch { workerDisabled = true; }
    }
    return background;
  }

  function disableWorker(): void {
    workerDisabled = true;
    background?.dispose();
  }

  function renderLocally(target: CanvasTarget, document: ImageDocument, options: CanvasRenderOptions, interactive: boolean): void {
    const engine = interactive
      ? interactiveRenderer ??= createInteractiveRenderer(document.source.id, image) : renderer;
    engine.render(target, document, options);
  }

  function refineAfter(document: ImageDocument): void {
    if (finalInteractiveDocument !== document) return;
    finalInteractiveDocument = null;
    previewDirty = true;
  }

  function uncropped(document: ImageDocument): ImageDocument {
    if (uncroppedView?.document !== document) {
      const { width, height } = document.source;
      uncroppedView = { document, shown: updateImageGeometry(updateImageBackground(document, null), { crop: { x: 0, y: 0, width, height }, outputSize: null }) };
    }
    return uncroppedView.shown;
  }

  function drawPreview(): void {
    if (disposed || preview === null) return;
    const document = state.document;
    const destination = preview;
    const { target, options } = destination;
    // Refresh and refinement follow the document; only the drawing uses the uncropped view.
    const shown = destination.uncropped ? uncropped(document) : document;
    const worker = workerFor(document);
    if (worker && processingPreview) return;
    previewDirty = false;
    const interactive = interactiveAdjustments || finalInteractiveDocument === document;
    if (!worker) {
      try {
        renderLocally(target, shown, options, interactive);
        if (interactive) refineAfter(document);
        if (previewDirty) schedulePreview();
      }
      catch (error) { report(error); }
      return;
    }
    const revision = previewRevision;
    const epoch = adjustmentEpoch;
    const { width, height } = target;
    const current = (): boolean => !disposed && preview === destination &&
      target.width === width && target.height === height && (
        previewRevision === revision || interactive && (
          document === state.document || interactiveAdjustments && adjustmentEpoch === epoch
        )
      );
    processingPreview = true;
    void worker.preview(shown, width, height, options, interactive).then(image => {
      // Completed frames from this gesture provide progress even when another
      // slider value is waiting. Cancel, geometry/history edits, and viewport
      // changes invalidate the gesture; its old frames must never reappear.
      try {
        if (current()) {
          presentFrame(target, image);
          if (interactive) refineAfter(document);
        }
      }
      finally { image.close(); }
    }).catch(error => {
      if (error instanceof WorkerUnavailableError) {
        disableWorker();
        if (current()) {
          try {
            renderLocally(target, shown, options, interactive);
            if (interactive) refineAfter(document);
          }
          catch (failure) { report(failure); }
        }
      } else if (current()) report(error);
    }).finally(() => {
      processingPreview = false;
      // Start the newest waiting job immediately instead of adding another
      // animation-frame delay after every worker response.
      if (previewDirty && frame === null) drawPreview();
    });
  }

  function schedulePreview(): void {
    if (preview === null || frame !== null || disposed) return;
    try {
      frame = globalThis.requestAnimationFrame(() => {
        frame = null;
        drawPreview();
      });
    } catch (error) {
      report(error);
    }
  }

  function invalidatePreview(): void {
    previewRevision++;
    previewDirty = true;
    schedulePreview();
  }

  function publish(document: ImageDocument, adjustmentOnly = false): EditorState {
    reconcileSelection(document);
    if (document === state.document && state.canUndo === history.canUndo && state.canRedo === history.canRedo &&
      state.isTransactionActive === history.isTransactionActive && state.selectedAnnotationId === selectedAnnotationId &&
      state.isDraggingAnnotation === (drag !== null)) return state;
    const documentChanged = document !== state.document;
    const transactionChanged = state.isTransactionActive !== history.isTransactionActive;
    const refine = interactiveAdjustments && transactionChanged && !history.isTransactionActive;
    if (documentChanged) finalInteractiveDocument = null;
    // If release overtakes the worker, show the final slider value at display
    // resolution before spending time on the source-quality refinement.
    if (refine && !documentChanged) finalInteractiveDocument = document;
    if (transactionChanged || documentChanged && (!adjustmentOnly || !history.isTransactionActive ||
      neutralEdits(document.adjustments, document.filter))) {
      adjustmentEpoch++;
      interactiveAdjustments = false;
    } else if (documentChanged && adjustmentOnly) interactiveAdjustments = true;
    const next = snapshot();
    state = next;
    notifications.push(next);
    if (documentChanged || refine) invalidatePreview();
    if (!notifying) {
      notifying = true;
      try {
        // Queue nested edits so every subscriber observes changes in commit order.
        for (const notification of notifications) {
          for (const listener of [...listeners]) {
            if (!listeners.has(listener)) continue;
            try { listener(notification); }
            catch (error) { report(error); }
          }
        }
      } finally {
        notifications.length = 0;
        notifying = false;
      }
    }
    return next;
  }

  function commit(document: ImageDocument, adjustmentOnly = false): EditorState {
    planImageTransform(document);
    backgroundBase = null;
    return publish(history.commit(document), adjustmentOnly);
  }

  return Object.freeze({
    get state(): EditorState { return state; },
    updateGeometry(changes: Partial<ImageGeometry>): EditorState {
      assertActive();
      assertNoDrag();
      return commit(updateImageGeometry(history.document, changes));
    },
    updateAdjustments(changes: Partial<ImageAdjustments>): EditorState {
      assertActive();
      assertNoDrag();
      return commit(updateImageAdjustments(history.document, changes), true);
    },
    updateFilter(filter: ImageFilter | null): EditorState {
      assertActive();
      assertNoDrag();
      return commit(updateImageFilter(history.document, filter), true);
    },
    updateBackground(background: ImageBackground | null): EditorState {
      assertActive();
      assertNoDrag();
      const base = backgroundBase ?? history.document;
      const document = updateImageBackground(base, background);
      planImageTransform(document);
      // Subscribers can edit during publishing, so remember the base first.
      const committed = history.commit(document);
      backgroundBase = history.isTransactionActive ? base : null;
      return publish(committed);
    },
    addAnnotation(annotation: Annotation): EditorState {
      assertActive();
      assertNoDrag();
      return commit(addAnnotation(history.document, annotation));
    },
    updateAnnotation(annotation: Annotation): EditorState {
      assertActive();
      assertNoDrag();
      return commit(updateAnnotation(history.document, annotation));
    },
    removeAnnotation(id: string): EditorState {
      assertActive();
      assertNoDrag();
      return commit(removeAnnotation(history.document, id));
    },
    reorderAnnotation(id: string, index: number): EditorState {
      assertActive();
      assertNoDrag();
      return commit(reorderAnnotation(history.document, id, index));
    },
    selectAnnotation(id: string | null): EditorState {
      assertActive();
      assertNoDrag();
      if (id !== null && !history.document.annotations.some((annotation) => annotation.id === id)) {
        throw new RangeError('Annotation id does not exist in the document.');
      }
      selectedAnnotationId = id;
      return publish(history.document);
    },
    beginAnnotationDrag(point: Point, options: AnnotationHitTestOptions = {}): EditorState {
      assertActive();
      if (history.isTransactionActive) throw new Error('Finish or cancel the active history transaction first.');
      const origin = { x: point.x, y: point.y };
      const { a, b, c, d, e, f } = options.outputToCanvas ?? identityMatrix();
      const outputToCanvas = { a, b, c, d, e, f };
      const canvasToOutput = invertMatrix(outputToCanvas);
      const id = hitTestAnnotation(history.document, origin, { outputToCanvas, tolerance: options.tolerance ?? 0 });
      if (id === null) {
        selectedAnnotationId = null;
        return publish(history.document);
      }
      const annotation = history.document.annotations.find((node) => node.id === id)!;
      history.beginTransaction();
      selectedAnnotationId = id;
      drag = { annotation, origin, canvasToOutput };
      return publish(history.document);
    },
    updateAnnotationDrag(point: Point): EditorState {
      assertActive();
      if (drag === null) throw new Error('No annotation drag is active.');
      const { x, y } = point;
      const dx = x - drag.origin.x;
      const dy = y - drag.origin.y;
      if (![x, y, dx, dy].every(Number.isFinite)) {
        throw new RangeError('Annotation drag coordinates must remain finite.');
      }
      const { annotation, canvasToOutput } = drag;
      const { transform } = annotation;
      const outputDx = canvasToOutput.a * dx + canvasToOutput.c * dy;
      const outputDy = canvasToOutput.b * dx + canvasToOutput.d * dy;
      // Apply an output-space translation to the original transform. Map only
      // the displacement so viewport translation cannot cancel small movements.
      return commit(updateAnnotation(history.document, {
        ...annotation,
        transform: {
          ...transform,
          e: transform.e + outputDx,
          f: transform.f + outputDy,
        },
      }));
    },
    beginTransaction(): EditorState {
      assertActive();
      backgroundBase = null;
      return publish(history.beginTransaction());
    },
    commitTransaction(): EditorState {
      assertActive();
      const document = history.commitTransaction();
      backgroundBase = null;
      drag = null;
      return publish(document);
    },
    cancelTransaction(): EditorState {
      assertActive();
      const document = history.cancelTransaction();
      backgroundBase = null;
      drag = null;
      return publish(document);
    },
    undo(): EditorState {
      assertActive();
      return publish(history.undo());
    },
    redo(): EditorState {
      assertActive();
      return publish(history.redo());
    },
    revert(): EditorState {
      assertActive();
      assertNoDrag();
      return commit(createImageDocument(history.document.source));
    },
    subscribe(listener: (state: EditorState) => void): () => void {
      assertActive();
      if (typeof listener !== 'function') throw new TypeError('Subscriber must be a function.');
      const subscription = (state: EditorState): void => { listener(state); };
      listeners.add(subscription);
      return () => { listeners.delete(subscription); };
    },
    renderFilterThumbnail(target: CanvasTarget, filter: ImageFilter | null): void {
      assertActive();
      const document = updateImageBackground({ ...history.document, filter, annotations: [] }, null);
      const { width, height } = planImageTransform(document).outputSize;
      const scale = Math.max(target.width / width, target.height / height);
      thumbnailRenderer ??= createInteractiveRenderer(document.source.id, image);
      thumbnailRenderer.render(target, document, {
        outputToCanvas: { a: scale, b: 0, c: 0, d: scale, e: (target.width - width * scale) / 2, f: (target.height - height * scale) / 2 },
      });
    },
    setPreview(target: CanvasTarget | null, options: PreviewOptions = {}): void {
      assertActive();
      if (target === null) {
        previewRevision++;
        previewDirty = false;
        preview = null;
        if (frame !== null) globalThis.cancelAnimationFrame(frame);
        frame = null;
        return;
      }
      if (
        typeof globalThis.requestAnimationFrame !== 'function' ||
        typeof globalThis.cancelAnimationFrame !== 'function'
      ) {
        throw new Error('Preview scheduling requires animation frame support.');
      }
      const { outputToCanvas, imageSmoothingEnabled, imageSmoothingQuality, uncropped: whole = false } = options;
      if (typeof whole !== 'boolean') throw new TypeError('Preview option uncropped must be a boolean.');
      preview = {
        target,
        uncropped: whole,
        options: {
          // DOMMatrix coefficients are prototype getters, so object spread loses them.
          ...(outputToCanvas === undefined ? {} : {
            outputToCanvas: {
              a: outputToCanvas.a, b: outputToCanvas.b, c: outputToCanvas.c,
              d: outputToCanvas.d, e: outputToCanvas.e, f: outputToCanvas.f,
            },
          }),
          ...(imageSmoothingEnabled === undefined ? {} : { imageSmoothingEnabled }),
          ...(imageSmoothingQuality === undefined ? {} : { imageSmoothingQuality }),
        },
      };
      invalidatePreview();
    },
    async exportPng(): Promise<Blob> {
      assertActive();
      const document = state.document;
      exports++;
      try {
        const worker = workerFor(document);
        if (worker) {
          try { return await worker.exportPng(document); }
          catch (error) {
            if (!(error instanceof WorkerUnavailableError)) throw error;
            disableWorker();
          }
        }
        return await renderer.exportPng(document);
      } finally {
        exports--;
        if (disposed && exports === 0) renderer.dispose();
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      previewRevision++;
      previewDirty = false;
      if (frame !== null) globalThis.cancelAnimationFrame(frame);
      frame = null;
      preview = null;
      listeners.clear();
      notifications.length = 0;
      if (history.isTransactionActive) {
        history.cancelTransaction();
        drag = null;
        reconcileSelection(history.document);
        state = snapshot();
      }
      background?.dispose();
      interactiveRenderer?.dispose();
      thumbnailRenderer?.dispose();
      if (exports === 0) renderer.dispose();
    },
  });
}
