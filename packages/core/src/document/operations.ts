import { multiplyMatrices } from '../geometry/matrix.js';
import type { Size } from '../geometry/types.js';
import type { Annotation } from '../scene/annotation.js';
import { copyImageDocument, sameGeometry } from './model.js';
import type { ImageAdjustments, ImageBackground, ImageDocument, ImageFilter, ImageGeometry } from './model.js';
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

/** Keeps annotations on the source content they mark when a document's output space changes. */
function anchorAnnotations(current: ImageDocument, next: ImageDocument): ImageDocument {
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

/** The output size a document has without an explicit one. */
function naturalSize(document: ImageDocument): Size {
  return planImageTransform({ ...document, geometry: { ...document.geometry, outputSize: null } }).outputSize;
}

/**
 * Places the image on a background, or removes it with null. Annotations stay anchored to the
 * image. An explicit output size keeps its scale, so it grows or shrinks with the padding.
 */
export function updateImageBackground(document: ImageDocument, background: ImageBackground | null): ImageDocument {
  const current = copyImageDocument(document);
  let next = copyImageDocument({ ...current, background });
  if ((current.background?.padding ?? 0) === (next.background?.padding ?? 0)) return next;
  const { outputSize } = current.geometry;
  if (outputSize !== null) {
    const before = naturalSize(current);
    const after = naturalSize(next);
    next = copyImageDocument({ ...next, geometry: { ...next.geometry, outputSize: {
      width: Math.max(1, Math.round(after.width * outputSize.width / before.width)),
      height: Math.max(1, Math.round(after.height * outputSize.height / before.height)),
    } } });
  }
  return current.annotations.length === 0 ? next : anchorAnnotations(current, next);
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
  return anchorAnnotations(current, next);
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
