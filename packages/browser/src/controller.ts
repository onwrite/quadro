import {
  addAnnotation, createImageHistory, planImageTransform, removeAnnotation,
  reorderAnnotation, updateAnnotation, updateImageGeometry,
} from '@image-editor/core';
import type { Annotation, ImageDocument, ImageGeometry } from '@image-editor/core';
import { createCanvasRenderer } from './renderer.js';
import type { CanvasRenderOptions, CanvasTarget } from './renderer.js';

/** One immutable snapshot for document subscribers and undo/redo controls. */
export interface EditorState {
  readonly document: ImageDocument;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Live drafts are visible in document; undo/redo are disabled until resolved. */
  readonly isTransactionActive: boolean;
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
  /** Annotation commands commit one step, or update a transaction. Nodes are complete replacements. */
  readonly addAnnotation: (annotation: Annotation) => EditorState;
  readonly updateAnnotation: (annotation: Annotation) => EditorState;
  readonly removeAnnotation: (id: string) => EditorState;
  readonly reorderAnnotation: (id: string, index: number) => EditorState;
  /** Begins a group of live edits. Nested transactions throw. */
  readonly beginTransaction: () => EditorState;
  /** Commits the final draft as one undo step. Identical final values add no step. */
  readonly commitTransaction: () => EditorState;
  /** Restores the starting document and preserves its undo/redo stacks. */
  readonly cancelTransaction: () => EditorState;
  readonly undo: () => EditorState;
  readonly redo: () => EditorState;
  /** Synchronous change notifications; returns an idempotent unsubscribe function. */
  readonly subscribe: (listener: (state: EditorState) => void) => () => void;
  /** Sets/replaces the caller-sized preview and schedules a draw; null detaches it. */
  readonly setPreview: (target: CanvasTarget | null, options?: CanvasRenderOptions) => void;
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
 * Geometry is validated before committing. Viewport settings stay outside history.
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
  let state: EditorState = snapshot();
  let disposed = false;
  let preview: { target: CanvasTarget; options: CanvasRenderOptions } | null = null;
  let frame: number | null = null;
  const listeners = new Set<(state: EditorState) => void>();
  const notifications: EditorState[] = [];
  let notifying = false;

  function snapshot(): EditorState {
    return Object.freeze({
      document: history.document, canUndo: history.canUndo, canRedo: history.canRedo,
      isTransactionActive: history.isTransactionActive,
    });
  }

  function assertActive(): void {
    if (disposed) throw new Error('Editor controller has been disposed.');
  }

  function report(error: unknown): void {
    if (onError === undefined) {
      reportUnhandled(error);
    } else {
      try { onError(error); }
      catch (handlerError) { reportUnhandled(handlerError); }
    }
  }

  function schedulePreview(): void {
    if (preview === null || frame !== null || disposed) return;
    try {
      frame = globalThis.requestAnimationFrame(() => {
        frame = null;
        if (disposed || preview === null) return;
        try { renderer.render(preview.target, state.document, preview.options); }
        catch (error) { report(error); }
      });
    } catch (error) {
      report(error);
    }
  }

  function publish(document: ImageDocument): EditorState {
    if (document === state.document && state.canUndo === history.canUndo && state.canRedo === history.canRedo &&
      state.isTransactionActive === history.isTransactionActive) return state;
    const documentChanged = document !== state.document;
    const next = snapshot();
    state = next;
    notifications.push(next);
    if (documentChanged) schedulePreview();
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

  function commit(document: ImageDocument): EditorState {
    planImageTransform(document);
    return publish(history.commit(document));
  }

  return Object.freeze({
    get state(): EditorState { return state; },
    updateGeometry(changes: Partial<ImageGeometry>): EditorState {
      assertActive();
      return commit(updateImageGeometry(history.document, changes));
    },
    addAnnotation(annotation: Annotation): EditorState {
      assertActive();
      return commit(addAnnotation(history.document, annotation));
    },
    updateAnnotation(annotation: Annotation): EditorState {
      assertActive();
      return commit(updateAnnotation(history.document, annotation));
    },
    removeAnnotation(id: string): EditorState {
      assertActive();
      return commit(removeAnnotation(history.document, id));
    },
    reorderAnnotation(id: string, index: number): EditorState {
      assertActive();
      return commit(reorderAnnotation(history.document, id, index));
    },
    beginTransaction(): EditorState {
      assertActive();
      return publish(history.beginTransaction());
    },
    commitTransaction(): EditorState {
      assertActive();
      return publish(history.commitTransaction());
    },
    cancelTransaction(): EditorState {
      assertActive();
      return publish(history.cancelTransaction());
    },
    undo(): EditorState {
      assertActive();
      return publish(history.undo());
    },
    redo(): EditorState {
      assertActive();
      return publish(history.redo());
    },
    subscribe(listener: (state: EditorState) => void): () => void {
      assertActive();
      if (typeof listener !== 'function') throw new TypeError('Subscriber must be a function.');
      const subscription = (state: EditorState): void => { listener(state); };
      listeners.add(subscription);
      return () => { listeners.delete(subscription); };
    },
    setPreview(target: CanvasTarget | null, options: CanvasRenderOptions = {}): void {
      assertActive();
      if (target === null) {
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
      const { outputToCanvas, imageSmoothingEnabled, imageSmoothingQuality } = options;
      preview = {
        target,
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
      schedulePreview();
    },
    async exportPng(): Promise<Blob> {
      assertActive();
      return renderer.exportPng(state.document);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (frame !== null) globalThis.cancelAnimationFrame(frame);
      frame = null;
      preview = null;
      listeners.clear();
      notifications.length = 0;
      if (history.isTransactionActive) {
        history.cancelTransaction();
        state = snapshot();
      }
      renderer.dispose();
    },
  });
}
