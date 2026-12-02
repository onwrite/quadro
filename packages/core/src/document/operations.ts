import { multiplyMatrices } from '../geometry/matrix.js';
import type { Annotation } from '../scene/annotation.js';
import { copyImageDocument, sameGeometry } from './model.js';
import type { ImageAdjustments, ImageDocument, ImageFilter, ImageGeometry } from './model.js';
import { planImageTransform } from './transform.js';

/** Applies source pixel edits without changing geometry or annotation coordinates/style. */
export function updateImageAdjustments(document: ImageDocument, changes: Partial<ImageAdjustments>): ImageDocument {
  const current = copyImageDocument(document);
  return copyImageDocument({ ...current, adjustments: { ...current.adjustments, ...changes } });
}

/** Applies a filter look, or removes it with null, without changing anything else. */
export function updateImageFilter(document: ImageDocument, filter: ImageFilter | null): ImageDocument {
  return copyImageDocument({ ...copyImageDocument(document), filter });
}

/**
 * Replaces supplied geometry fields and keeps annotations anchored to source content.
 * Local geometry and styling are retained; each local-to-output transform is remapped.
 * Annotations outside the new crop remain in the document. No-op geometry is not remapped.
 */
export function updateImageGeometry(document: ImageDocument, changes: Partial<ImageGeometry>): ImageDocument {
  const current = copyImageDocument(document);
  const next = copyImageDocument({ ...current, geometry: { ...current.geometry, ...changes } });
  if (current.annotations.length === 0 || sameGeometry(current.geometry, next.geometry)) return next;
  const mapping = multiplyMatrices(
    planImageTransform(next).sourceToOutput,
    planImageTransform(current).outputToSource,
  );
  return copyImageDocument({
    ...next,
    annotations: current.annotations.map((annotation) => ({
      ...annotation, transform: multiplyMatrices(mapping, annotation.transform),
    })),
  });
}

function annotationIndex(document: ImageDocument, id: string): number {
  const index = document.annotations.findIndex((annotation) => annotation.id === id);
  if (index < 0) throw new RangeError('Annotation id does not exist in the document.');
  return index;
}

/** Appends a complete annotation at the front of painter order. Duplicate ids throw. */
export function addAnnotation(document: ImageDocument, annotation: Annotation): ImageDocument {
  const current = copyImageDocument(document);
  return copyImageDocument({ ...current, annotations: [...current.annotations, annotation] });
}

/** Replaces a complete annotation by its id, retaining its position. Missing ids throw. */
export function updateAnnotation(document: ImageDocument, annotation: Annotation): ImageDocument {
  const current = copyImageDocument(document);
  const index = annotationIndex(current, annotation.id);
  const annotations = [...current.annotations];
  annotations[index] = annotation;
  return copyImageDocument({ ...current, annotations });
}

/** Removes one annotation by id. Missing ids throw. */
export function removeAnnotation(document: ImageDocument, id: string): ImageDocument {
  const current = copyImageDocument(document);
  const annotations = [...current.annotations];
  annotations.splice(annotationIndex(current, id), 1);
  return copyImageDocument({ ...current, annotations });
}

/** Moves a node to its final zero-based painter index, in [0, length - 1]. */
export function reorderAnnotation(document: ImageDocument, id: string, index: number): ImageDocument {
  const current = copyImageDocument(document);
  const previous = annotationIndex(current, id);
  if (!Number.isSafeInteger(index) || index < 0 || index >= current.annotations.length) {
    throw new RangeError('Annotation index must be an integer within the document annotation list.');
  }
  const annotations = [...current.annotations];
  const annotation = annotations.splice(previous, 1)[0]!;
  annotations.splice(index, 0, annotation);
  return copyImageDocument({ ...current, annotations });
}
