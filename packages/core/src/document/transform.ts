import {
  invertMatrix,
  multiplyMatrices,
  rotationMatrix,
  scaleMatrix,
  translationMatrix,
} from '../geometry/matrix.js';
import { transformRect } from '../geometry/rectangle.js';
import type { AffineMatrix, Rect, Size } from '../geometry/types.js';
import { copyImageDocument } from './model.js';
import type { ImageDocument } from './model.js';

/** A derived geometry plan shared by future preview and export renderers. */
export interface ImageTransformPlan {
  /** The source region to sample; rendering must clip to this crop before rotation. */
  readonly sourceRect: Rect;
  readonly outputSize: Size;
  readonly sourceToOutput: AffineMatrix;
  readonly outputToSource: AffineMatrix;
}

function imageRotation(radians: number): AffineMatrix {
  const rotation = rotationMatrix(radians);
  const quarterTurns = radians / (Math.PI / 2);
  // Exact coefficients prevent quarter turns from adding a pixel via trig roundoff.
  if (Number.isSafeInteger(quarterTurns)) {
    const turn = (quarterTurns % 4 + 4) % 4;
    const a = turn === 0 ? 1 : turn === 2 ? -1 : 0;
    const b = turn === 1 ? 1 : turn === 3 ? -1 : 0;
    // For large angles, division can round a non-quarter turn to an integer.
    // Snap only when the actual trig results agree within machine roundoff.
    const tolerance = 4 * Number.EPSILON;
    if (Math.abs(rotation.a - a) <= tolerance && Math.abs(rotation.b - b) <= tolerance) {
      return { a, b, c: b === 0 ? 0 : -b, d: a, e: 0, f: 0 };
    }
  }
  return rotation;
}

/**
 * Derives crop → flips → rotation → background padding → resize without changing document state.
 * Natural output dimensions round up to whole pixels without rescaling content.
 * Explicit outputSize scales the padded bounds independently on each axis.
 * Validates restored plain documents; throws if geometry has no finite inverse.
 */
export function planImageTransform(document: ImageDocument): ImageTransformPlan {
  const { geometry, background } = copyImageDocument(document);
  const { crop } = geometry;
  const orientation = multiplyMatrices(
    imageRotation(geometry.rotation),
    scaleMatrix(geometry.flipX ? -1 : 1, geometry.flipY ? -1 : 1),
  );
  const bounds = transformRect({ x: 0, y: 0, width: crop.width, height: crop.height }, orientation);
  // Whole-pixel padding keeps an unresized image on the output's pixel grid.
  const padding = background === null ? 0 : Math.round(background.padding * Math.min(bounds.width, bounds.height));
  const natural = { width: bounds.width + 2 * padding, height: bounds.height + 2 * padding };
  const outputSize = geometry.outputSize ?? {
    width: Math.ceil(natural.width),
    height: Math.ceil(natural.height),
  };
  if (
    !Number.isSafeInteger(outputSize.width) || outputSize.width <= 0 ||
    !Number.isSafeInteger(outputSize.height) || outputSize.height <= 0
  ) {
    throw new RangeError('Transformed output dimensions must be positive safe integers.');
  }
  const resize = geometry.outputSize === null
    ? scaleMatrix(1)
    : scaleMatrix(outputSize.width / natural.width, outputSize.height / natural.height);
  const sourceToOutput = multiplyMatrices(
    resize,
    multiplyMatrices(
      translationMatrix(padding - bounds.x, padding - bounds.y),
      multiplyMatrices(orientation, translationMatrix(-crop.x, -crop.y)),
    ),
  );

  return Object.freeze({
    sourceRect: crop,
    outputSize: Object.freeze({ width: outputSize.width, height: outputSize.height }),
    sourceToOutput: Object.freeze(sourceToOutput),
    outputToSource: Object.freeze(invertMatrix(sourceToOutput)),
  });
}
