import { sameAnnotations } from '../scene/annotation.js';
import { copyImageDocument, sameGeometry } from './model.js';
import type { ImageDocument } from './model.js';

/** A history of immutable document snapshots for one original image at a time. */
export interface ImageHistory {
  readonly document: ImageDocument;
  /** Navigation is unavailable while a transaction is active. */
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly isTransactionActive: boolean;
  /** Commits one undo step, or updates an active transaction's draft. */
  readonly commit: (document: ImageDocument) => ImageDocument;
  /** Begins one transaction. Nested transactions throw. */
  readonly beginTransaction: () => ImageDocument;
  /** Records the whole transaction as one step. Identical final values preserve redo. */
  readonly commitTransaction: () => ImageDocument;
  /** Restores the starting snapshot and leaves both history stacks intact. */
  readonly cancelTransaction: () => ImageDocument;
  /** Returns the prior snapshot, or current if unavailable. Throws during a transaction. */
  readonly undo: () => ImageDocument;
  /** Returns the next snapshot, or current if unavailable. Throws during a transaction. */
  readonly redo: () => ImageDocument;
  /** Clears both stacks; optionally replaces the source. Throws during a transaction. */
  readonly reset: (document?: ImageDocument) => ImageDocument;
}

function sameEdits(left: ImageDocument, right: ImageDocument): boolean {
  return left.adjustments.exposure === right.adjustments.exposure &&
    left.adjustments.brightness === right.adjustments.brightness &&
    left.adjustments.contrast === right.adjustments.contrast &&
    left.adjustments.saturation === right.adjustments.saturation &&
    left.filter?.name === right.filter?.name && left.filter?.strength === right.filter?.strength &&
    left.background?.name === right.background?.name && left.background?.padding === right.background?.padding &&
    left.background?.cornerRadius === right.background?.cornerRadius && left.background?.shadow === right.background?.shadow &&
    sameGeometry(left.geometry, right.geometry) && sameAnnotations(left.annotations, right.annotations);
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
  let transactionStart: ImageDocument | null = null;
  const past: ImageDocument[] = [];
  const future: ImageDocument[] = [];

  function assertNoTransaction(): void {
    if (transactionStart !== null) throw new Error('Finish or cancel the active history transaction first.');
  }

  function record(previous: ImageDocument): void {
    past.push(previous);
    if (past.length > maxUndoSteps) past.shift();
    future.length = 0;
  }

  return Object.freeze({
    get document(): ImageDocument {
      return current;
    },
    get canUndo(): boolean {
      return transactionStart === null && past.length > 0;
    },
    get canRedo(): boolean {
      return transactionStart === null && future.length > 0;
    },
    get isTransactionActive(): boolean {
      return transactionStart !== null;
    },
    commit(document: ImageDocument): ImageDocument {
      const next = copyImageDocument(document);
      if (
        next.source.id !== current.source.id ||
        next.source.width !== current.source.width || next.source.height !== current.source.height
      ) {
        throw new RangeError('Committed documents must keep the current source. Use reset to replace it.');
      }
      if (sameEdits(current, next)) return current;
      if (transactionStart === null) record(current);
      current = next;
      return current;
    },
    beginTransaction(): ImageDocument {
      assertNoTransaction();
      transactionStart = current;
      return current;
    },
    commitTransaction(): ImageDocument {
      if (transactionStart === null) throw new Error('No history transaction is active.');
      if (sameEdits(transactionStart, current)) current = transactionStart;
      else record(transactionStart);
      transactionStart = null;
      return current;
    },
    cancelTransaction(): ImageDocument {
      if (transactionStart === null) throw new Error('No history transaction is active.');
      current = transactionStart;
      transactionStart = null;
      return current;
    },
    undo(): ImageDocument {
      assertNoTransaction();
      const previous = past.pop();
      if (previous !== undefined) {
        future.push(current);
        current = previous;
      }
      return current;
    },
    redo(): ImageDocument {
      assertNoTransaction();
      const next = future.pop();
      if (next !== undefined) {
        past.push(current);
        current = next;
      }
      return current;
    },
    reset(document: ImageDocument = current): ImageDocument {
      assertNoTransaction();
      const next = copyImageDocument(document);
      past.length = 0;
      future.length = 0;
      current = next;
      return current;
    },
  });
}
