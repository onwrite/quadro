# @image-editor/core

Dependency-free geometry and image documents shared by the future processing pipeline
and scene graph. Values are readonly structural objects, and operations return new
values without mutating inputs. There are no classes, browser APIs, or implicit
global transforms. Geometry primitives use TypeScript readonly contracts; document
snapshots and derived image plans are also deeply frozen at runtime.

## Coordinate and numeric conventions

- Coordinates are continuous, with x increasing rightward and y downward. No rounding to pixels occurs.
- Inputs must contain finite numbers. Callers validate external data at their boundaries; ordinary operations do not repeatedly validate each coefficient.
- Rectangles use `{ x, y, width, height }`, with a top-left origin and non-negative dimensions. Zero dimensions are valid. Pass signed drag dimensions through `normalizeRect` first.
- Rotation uses radians about the origin; positive angles are clockwise in y-down coordinates.
- Matrices use `{ a, b, c, d, e, f }`: `x' = a*x + c*y + e`, `y' = b*x + d*y + f`.
- `multiplyMatrices(left, right)` applies `right` first. Translation, rotation, and scaling can be composed to operate around a pivot.
- Floating-point round trips are approximate. Inversion throws `RangeError` for singular matrices or non-finite inversion arithmetic, including numeric overflow/underflow. It uses no fixed epsilon cutoff.

## Public API

| Export | Contract |
| --- | --- |
| `Point`, `Size`, `Rect`, `AffineMatrix` | Readonly structural types. |
| `identityMatrix()` | Fresh identity transform. |
| `translationMatrix(x, y)` | Translation. |
| `scaleMatrix(x, y = x)` | Origin-based scaling; negative factors reflect, zero factors collapse. |
| `rotationMatrix(radians)` | Origin-based rotation. |
| `multiplyMatrices(left, right)` | Composition: `left × right`. |
| `invertMatrix(matrix)` | Inverse or explicit `RangeError`. |
| `transformPoint(point, matrix)` | Affine point transformation. |
| `normalizeRect(rect)` | Preserve covered area while normalizing signed dimensions. |
| `containsPoint(rect, point)` | Inclusive boundary containment, including zero-area rectangles. |
| `intersectRects(left, right)` | Positive-area overlap; returns `null` for touching/disjoint/zero-area overlap. |
| `unionRects(left, right)` | Smallest axis-aligned enclosing rectangle, including zero-area inputs. |
| `transformRect(rect, matrix)` | Axis-aligned bounds of all four transformed corners. |
| `coordinateTransform(sourceToReference, targetToReference)` | Conversion matrix: `inverse(targetToReference) × sourceToReference`. |
| `convertPoint(point, sourceToReference, targetToReference)` | One-off conversion using the same convention. |

## Examples

```ts
import {
  convertPoint,
  coordinateTransform,
  identityMatrix,
  multiplyMatrices,
  scaleMatrix,
  transformPoint,
  translationMatrix,
} from '@image-editor/core';

// Zoom an image by 2×, then place it at viewport position (100, 50).
const imageToViewport = multiplyMatrices(
  translationMatrix(100, 50),
  scaleMatrix(2),
);
const viewportPoint = transformPoint({ x: 10, y: 20 }, imageToViewport);
// { x: 120, y: 90 }

// Both spaces map to the same reference space (the viewport here).
const imagePoint = convertPoint(viewportPoint, identityMatrix(), imageToViewport);
// Approximately { x: 10, y: 20 }

// Invert once when converting many pointer positions or annotation points.
const viewportToImage = coordinateTransform(identityMatrix(), imageToViewport);
const nextImagePoint = transformPoint({ x: 140, y: 110 }, viewportToImage);
// Approximately { x: 20, y: 30 }
```

To convert rectangle bounds, pass the reusable conversion matrix to `transformRect`.
Rotation and shear may enlarge axis-aligned bounds; applying an inverse to those
bounds does not recover the original rectangle. Preserve the original rectangle
and transform instead of repeatedly transforming bounds.

## Image documents and transform plans

The document stores metadata for the original image and persistent geometry edits.
`source.id` is an opaque identifier; the application manages its corresponding image
resource separately. Source and explicit output dimensions must be positive safe
integer pixel counts. Crop coordinates can be fractional, but the crop must have
positive area and lie completely within the original source.

| Export | Contract |
| --- | --- |
| `ImageSource` | Original image `{ id, width, height }` metadata. |
| `ImageGeometry` | Source-space crop, clockwise rotation in radians, `flipX`/`flipY`, and optional exact `outputSize` (`null` for natural scale). |
| `ImageDocument` | `{ source, geometry }`; serializable state without image handles or viewport state. |
| `ImageTransformPlan` | Sampled `sourceRect`, integer `outputSize`, `sourceToOutput`, and `outputToSource`. |
| `createImageDocument(source, geometry = {})` | Validated immutable snapshot; defaults to the full untransformed image. Copies caller-owned objects. |
| `updateImageGeometry(document, changes)` | New validated snapshot; unspecified fields remain, while supplied crop/size objects replace the complete field. |
| `planImageTransform(document)` | Pure derived geometry for crop → source-axis flips → rotation → resize. |

Rotation occurs after cropping and flipping. Rotated bounds are rebased to a top-left
output origin. Quarter turns within machine roundoff use exact matrix coefficients
to avoid extra pixels. At natural scale, canvas dimensions round up to whole
pixels and content keeps its scale; there can be a subpixel margin at the right and
bottom. An explicit output size scales the rotated bounds independently along each
axis, so it can change the aspect ratio. Set `outputSize: null` to restore natural scale.

Document creation and updates reject invalid numeric values with `RangeError`, and
invalid source identifiers or flip flags with `TypeError`. Planning also rejects
unrepresentable output dimensions or a transform with no finite inverse. These are
numeric bounds, not browser canvas size or memory limits; those belong to the future
resource/rendering boundary.

Defaults apply only during document creation. Planning and updates require complete
document geometry and reject omitted fields in restored snapshots.

```ts
import {
  createImageDocument,
  planImageTransform,
  transformPoint,
  updateImageGeometry,
} from '@image-editor/core';

const original = createImageDocument({ id: 'uploaded-image', width: 400, height: 300 });
const edited = updateImageGeometry(original, {
  crop: { x: 10, y: 20, width: 120, height: 80 },
  rotation: Math.PI / 2,
});
const plan = planImageTransform(edited);
// outputSize: { width: 80, height: 120 }
const outputPoint = transformPoint({ x: 10, y: 20 }, plan.sourceToOutput);
// { x: 80, y: 0 }
const sourcePoint = transformPoint(outputPoint, plan.outputToSource);
// { x: 10, y: 20 }

// Serialize only the document; plans can be recomputed.
const saved = JSON.stringify(edited);
const parsed = JSON.parse(saved);
// An empty update validates and freezes the complete saved geometry without defaults.
const restored = updateImageGeometry(parsed, {});
```

Prior snapshots remain unchanged and can be retained for undo/redo. A history
controller is not implemented yet. Compute a plan when document geometry changes
and reuse it during viewport pan/zoom. Future renderers must sample or clip the
`sourceRect` before applying the transform, so pixels outside the crop do not leak
into the output after rotation.

## Source, output, and viewport spaces

- **Source** refers to the original image. Crops remain in this coordinate space.
- **Output** refers to the transformed image. Future annotations live in this space.
- **Viewport** controls display and interaction. Keep its transform outside the document.

Compose an application-owned `outputToViewport` matrix with `plan.sourceToOutput`
to map source points to the viewport. Changing this matrix does not change the image
document or export plan.

When geometry changes, output points can stay anchored to their source content:

```ts
import { coordinateTransform, transformPoint } from '@image-editor/core';

// Both output spaces map into the same reference space: the original source.
const oldOutputToNewOutput = coordinateTransform(
  oldPlan.outputToSource,
  newPlan.outputToSource,
);
const remappedPoint = transformPoint(oldOutputPoint, oldOutputToNewOutput);
```

This maps coordinates only. It does not create annotations or decide whether points
outside a changed crop should be hidden or removed.
