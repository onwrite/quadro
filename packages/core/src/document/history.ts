import { copyImageDocument } from './model.js';
import type { ImageDocument, ImageGeometry } from './model.js';

/** A history of immutable document snapshots for one original image at a time. */
export interface ImageHistory {
  readonly document: ImageDocument;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Commits one undo step. Identical geometry is a no-op and preserves redo. */
  readonly commit: (document: ImageDocument) => ImageDocument;
  /** Returns the prior snapshot, or the current snapshot if undo is unavailable. */
  readonly undo: () => ImageDocument;
  /** Returns the next snapshot, or the current snapshot if redo is unavailable. */
  readonly redo: () => ImageDocument;
  /** Clears both stacks. Optionally replaces the document, including its source. */
  readonly reset: (document?: ImageDocument) => ImageDocument;
}

function sameGeometry(left: ImageGeometry, right: ImageGeometry): boolean {
  return (
    left.crop.x === right.crop.x && left.crop.y === right.crop.y &&
    left.crop.width === right.crop.width && left.crop.height === right.crop.height &&
    left.rotation === right.rotation &&
    left.flipX === right.flipX && left.flipY === right.flipY &&
    (
      left.outputSize === null && right.outputSize === null ||
      left.outputSize !== null && right.outputSize !== null &&
      left.outputSize.width === right.outputSize.width &&
      left.outputSize.height === right.outputSize.height
    )
  );
}

/**
 * Creates a bounded history with at most maxUndoSteps retained transitions.
 * The limit must be a non-negative safe integer; zero disables undo retention.
 * Inputs are validated and copied before changing history. Commits must keep the
 * current source id and dimensions; use reset to load another original image.
 */
export function createImageHistory(
  document: ImageDocument,
  maxUndoSteps: number = 100,
): ImageHistory {
  if (!Number.isSafeInteger(maxUndoSteps) || maxUndoSteps < 0) {
    throw new RangeError('History limit must be a non-negative safe integer.');
  }
  let current = copyImageDocument(document);
  const past: ImageDocument[] = [];
  const future: ImageDocument[] = [];

  return Object.freeze({
    get document(): ImageDocument {
      return current;
    },
    get canUndo(): boolean {
      return past.length > 0;
    },
    get canRedo(): boolean {
      return future.length > 0;
    },
    commit(document: ImageDocument): ImageDocument {
      const next = copyImageDocument(document);
      if (
        next.source.id !== current.source.id ||
        next.source.width !== current.source.width || next.source.height !== current.source.height
      ) {
        throw new RangeError('Committed documents must keep the current source. Use reset to replace it.');
      }
      if (sameGeometry(current.geometry, next.geometry)) {
        return current;
      }
      past.push(current);
      if (past.length > maxUndoSteps) {
        past.shift();
      }
      future.length = 0;
      current = next;
      return current;
    },
    undo(): ImageDocument {
      const previous = past.pop();
      if (previous !== undefined) {
        future.push(current);
        current = previous;
      }
      return current;
    },
    redo(): ImageDocument {
      const next = future.pop();
      if (next !== undefined) {
        past.push(current);
        current = next;
      }
      return current;
    },
    reset(document: ImageDocument = current): ImageDocument {
      const next = copyImageDocument(document);
      past.length = 0;
      future.length = 0;
      current = next;
      return current;
    },
  });
}
