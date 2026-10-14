# @image-editor/core

Dependency-free geometry shared by the future processing pipeline and scene graph.
Values are readonly structural objects, and operations return new values without
mutating inputs. There are no classes, browser APIs, or implicit global transforms.
Readonly is a TypeScript contract; returned objects are not frozen at runtime.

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
| `Point`, `Rect`, `AffineMatrix` | Readonly structural types. |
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
