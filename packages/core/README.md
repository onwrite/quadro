# @onwrite/quadro-core

Dependency-free geometry, image documents, and a minimal rectangle/line/path/text annotation
scene model. Values are readonly structural objects, and operations return new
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
} from '@onwrite/quadro-core';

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

The document stores metadata for the original image, persistent geometry and pixel edits, and
an ordered annotation scene.
`source.id` is an opaque identifier; the application manages its corresponding image
resource separately. Source and explicit output dimensions must be positive safe
integer pixel counts. Crop coordinates can be fractional, but the crop must have
positive area and lie completely within the original source.

| Export | Contract |
| --- | --- |
| `ImageSource` | Original image `{ id, width, height }` metadata. |
| `ImageGeometry` | Source-space crop, clockwise rotation in radians, `flipX`/`flipY`, and optional exact `outputSize` (`null` for natural scale). |
| `ImageAdjustments` | Source-image exposure in stops (−2 to +2, 0 unchanged), plus brightness, contrast, and saturation factors (0 to 2, 1 unchanged). |
| `ImageFilter` | A built-in look `{ name, strength }`: `name` is an `ImageFilterName` and `strength` runs from 0 (unchanged) to 1 (the full look). |
| `imageFilterNames` | The built-in looks in display order: `vivid`, `warm`, `cool`, `fade`, `film`, `mono`, `noir`, `dramatic`. |
| `ImageBackground` | A built-in background `{ name, padding, cornerRadius, shadow }` behind the image. `padding` and `cornerRadius` are fractions of the image's shorter side (0 to 0.5); `shadow` runs from 0 (none) to 1. |
| `imageBackgroundNames` | The built-in backgrounds in display order: `cobalt`, `aurora`, `violet`, `sunset`, `peach`, `mint`, `graphite`, `paper`. |
| `ImageDocument` | `{ source, geometry, adjustments, filter, background, annotations }`; serializable state without image handles or viewport state. `filter` is an `ImageFilter` or `null`, and `background` an `ImageBackground` or `null`. |
| `ImageTransformPlan` | Sampled `sourceRect`, integer `outputSize`, `sourceToOutput`, and `outputToSource`. |
| `createImageDocument(source, geometry = {}, annotations = [])` | Validated immutable snapshot; defaults to the full untransformed image, neutral adjustments, no filter, no background, and an empty scene. Copies caller-owned objects. |
| `updateImageGeometry(document, changes)` | New validated snapshot; supplied geometry fields replace complete fields. Remaps annotation transforms to preserve source anchoring. |
| `updateImageAdjustments(document, changes)` | New validated snapshot with supplied pixel edits. Geometry, annotation coordinates, and paint values are preserved. |
| `updateImageFilter(document, filter)` | New validated snapshot with the filter look replaced, or removed with `null`. Everything else is preserved. |
| `updateImageBackground(document, background)` | New validated snapshot with the background replaced, or removed with `null`. Annotations stay on the image, and an explicit `outputSize` keeps its scale, so it changes with the padding. |
| `planImageTransform(document)` | Pure derived geometry for crop → source-axis flips → rotation → background padding → resize. |

Rotation occurs after cropping and flipping. Rotated bounds are rebased to a top-left
output origin. Quarter turns within machine roundoff use exact matrix coefficients
to avoid extra pixels. At natural scale, canvas dimensions round up to whole
pixels and content keeps its scale; there can be a subpixel margin at the right and
bottom. A background adds its padding, rounded to whole pixels, on every side. An explicit
output size is the final size, background included; it scales the padded bounds independently
along each axis, so it can change the aspect ratio. Set `outputSize: null` to restore natural scale.

Document creation and updates reject invalid numeric values with `RangeError`, and
invalid source identifiers or flip flags with `TypeError`. Planning also rejects
unrepresentable output dimensions or a transform with no finite inverse. These are
numeric bounds, not browser canvas size or memory limits; those belong to the future
resource/rendering boundary.

Defaults apply only during document creation. Planning and updates require complete
document geometry and reject omitted fields in restored snapshots. Legacy documents
without an `annotations` field restore an empty scene, those without `adjustments`
restore neutral adjustments, and those without `filter` or `background` restore none. Older snapshots restore neutral contrast, saturation, and exposure
when those fields are absent.
Missing brightness in a supplied adjustment object, explicitly invalid adjustment values,
and malformed scenes are rejected. Every returned snapshot includes all four adjustments.
Unknown filter and background names are rejected with `TypeError`, and a strength or background
setting outside its range with `RangeError`.

Exposure applies first in linear RGB. Its −2 to +2 range is measured in stops,
with 0 unchanged. Negative stops multiply light by `2^exposure`; positive stops
apply that gain to luminance with a smooth highlight shoulder. A stop doubles/halves
light below the shoulder; highlights brighten less as they approach white. Colours
brighten as much as grays, and a colour that would pass white fades toward white at
the same luminance and hue instead of clipping. Black stays black, and darkening cannot recover already clipped
source detail. Older documents without exposure restore 0.

Brightness is a midtone lightness curve applied before image geometry and resampling,
with one gain for all three linear RGB channels. Black and white stay fixed. Darkening
works mostly on midtones and keeps deep shadows' separation; brightening lifts midtones
and rolls into white. Its range is 0–2, with 1 unchanged; 0 is the darkest adjustment,
and 2 is the brightest. See the Pixel adjustments section of the
`@onwrite/quadro-browser` README for the exact curves and sRGB conversion behavior.

Contrast follows brightness as an S-curve on cube-root linear luminance around sRGB
middle gray 128. Black and white stay fixed: more contrast deepens shadows without
making them black, and less contrast lightens them without lifting black to gray. It
preserves linear RGB proportions, and its lifts never clip a channel. Contrast 0 is the
softest curve, 1 is unchanged, and 2 is strongest.

Saturation adjusts Oklab chroma while retaining lightness and hue. A small
neutral blend fits the sRGB concavity near deep blue when necessary. A setting of 0 yields
perceptual grayscale and 1 is unchanged. Above 1, boosts scale with each color's
headroom: muted colors double their chroma at 2, while already vivid colors receive
smaller increases that keep growing across the range and never reach the gamut edge. Boosts fade out in deep shadows so colour
noise there is not amplified. Neutral gray stays gray. All stages keep
floating-point intermediates and encode/round to 8-bit sRGB only at final output.
Alpha and annotation paints are unchanged. The pipeline always starts from the original
source, without cumulative edits or resampling between stages.

A filter applies first, before exposure, as a preset colour look on the original
pixels; the adjustments then act on the filtered colours. Strength blends from the
unfiltered colour at 0 to the full look at 1. The looks are fixed recipes of white
balance, tone curves, Oklab chroma, shadow and highlight tints, and a lifted black
point; `mono` and `noir` are black and white. See the Filters section of the
`@onwrite/quadro-browser` README for each recipe.

Existing non-neutral adjustment snapshots from the earlier RGB implementation
render differently under these curves and color processing.
`updateImageAdjustments(document, { contrast: 1 })` resets only contrast,
retaining exposure, brightness, and saturation. Any field can be patched independently or several together.
These edits and the filter are included in serialization, history, and transactions alongside geometry
and scenes.

```ts
import {
  createImageDocument,
  planImageTransform,
  transformPoint,
  updateImageGeometry,
} from '@onwrite/quadro-core';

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

Prior snapshots remain unchanged and can be retained for undo/redo using
`createImageHistory`. Compute a plan when document geometry changes
and reuse it during viewport pan/zoom. Future renderers must sample or clip the
`sourceRect` before applying the transform, so pixels outside the crop do not leak
into the output after rotation.

## Source, output, and viewport spaces

- **Source** refers to the original image. Crops remain in this coordinate space.
- **Output** refers to the transformed image. Annotation transforms map local geometry into this space.
- **Viewport** controls display and interaction. Keep its transform outside the document.

Compose an application-owned `outputToViewport` matrix with `plan.sourceToOutput`
to map source points to the viewport. Changing this matrix does not change the image
document or export plan.

When geometry changes, output points can stay anchored to their source content:

```ts
import { coordinateTransform, transformPoint } from '@onwrite/quadro-core';

// Both output spaces map into the same reference space: the original source.
const oldOutputToNewOutput = coordinateTransform(
  oldPlan.outputToSource,
  newPlan.outputToSource,
);
const remappedPoint = transformPoint(oldOutputPoint, oldOutputToNewOutput);
```

This is the coordinate conversion applied automatically to annotation transforms by
`updateImageGeometry`. Viewport transformations do not remap the document.

## Annotation scene

`document.annotations` is an immutable array of serializable leaf nodes in painter
order: index `0` is at the back and the last index is at the front. Ids are non-empty
strings, unique within a document and supplied by the caller. All node fields are
required; `null` explicitly disables a rectangle fill or stroke.

| Type | Data |
| --- | --- |
| `Annotation` | Union of `RectangleAnnotation`, `LineAnnotation`, `PathAnnotation`, and `TextAnnotation`. |
| `RectangleAnnotation` | `type: 'rectangle'`, `id`, local `rect`, `transform`, `opacity`, nullable `fill` and `stroke`. Requires positive rectangle dimensions and at least one paint. |
| `LineAnnotation` | `type: 'line'`, `id`, distinct local `start`/`end` points, `transform`, `opacity`, and a required `stroke`. |
| `PathAnnotation` | `type: 'path'`, `id`, one or more finite local `points`, `transform`, `opacity`, and a required `stroke`. Single-point paths represent round dots. |
| `TextAnnotation` | `type: 'text'`, `id`, single-line `text`, local `position`, positive finite `fontSize`, `fill`, `transform`, and `opacity`. Uses the browser's built-in sans-serif font. |
| `AnnotationColor` | `{ r, g, b, a }`: integer RGB channels in `[0, 255]` and finite alpha in `[0, 1]`. |
| `AnnotationStroke` | `{ color, width }`: positive finite width in local coordinates. |

Node opacity is in `[0, 1]`. Transforms use the existing affine convention and must
have a finite inverse. Local coordinates, rectangle corners, and transformed
vertices must remain finite. Negative positions and positions outside the image are
allowed. Document operations copy every supported field and deeply freeze nested
geometry, transforms, colors, strokes, nodes, and the array.

Text position is the top-left of its line box, not the glyph baseline. Font size is
in local coordinates; the node transform scales, rotates, and reflects its glyphs.
Empty strings are valid editing drafts. CR, LF, and Unicode line/paragraph separators
are rejected. Font metrics and browser resources are never stored in the document;
the browser adapter measures text for interaction and draws it for preview/export.
Text remains anchored to source content through geometry edits like other nodes.

| Operation | Contract |
| --- | --- |
| `addAnnotation(document, annotation)` | Appends a complete node at the front of painter order. Duplicate ids throw `RangeError`. |
| `updateAnnotation(document, annotation)` | Replaces the complete node with that id, retaining its position. |
| `removeAnnotation(document, id)` | Removes the matching node. |
| `reorderAnnotation(document, id, index)` | Moves the node to its final zero-based index, in `[0, length - 1]`. |

Missing ids and invalid indices throw `RangeError`. Operations return new validated
documents without mutating inputs or committing history themselves. They can be
passed directly to `history.commit` for one undo step. Complete replacement keeps
updates explicit; spread an existing node to retain its other fields.

```ts
import { addAnnotation, createImageDocument, createImageHistory, translationMatrix } from '@onwrite/quadro-core';

const history = createImageHistory(createImageDocument({ id: 'image', width: 400, height: 300 }));
history.commit(addAnnotation(history.document, {
  type: 'rectangle', id: 'highlight',
  rect: { x: 0, y: 0, width: 40, height: 20 },
  transform: translationMatrix(20, 30), opacity: 1,
  fill: { r: 255, g: 200, b: 0, a: 0.5 }, stroke: null,
}));
history.undo();
history.redo();
```

When image geometry changes, the new node transform is
`newPlan.sourceToOutput × oldPlan.outputToSource × oldNode.transform`. This preserves
oriented rectangles, line endpoints, and freehand path points; local geometry and styling stay unchanged.
Stroke width scales with the node transform. Nodes outside a changed crop are
retained so expanding the crop can reveal them again. Unchanged geometry skips
remapping to prevent floating-point drift. A remapping that overflows or loses a
finite inverse throws before any history change.

The browser adapter draws these nodes over the image in both preview and PNG export,
clipping paints to the transformed crop footprint. Its controller exposes the same
four annotation commands with history, notifications, and scheduled previews.

## Undo/redo history

`createImageHistory(document, maxUndoSteps = 100)` creates a small runtime controller
that retains validated, immutable document snapshots. The limit is a non-negative
safe integer. Up to that many transitions are retained across the undo and redo
stacks combined, plus the current snapshot; `0` accepts edits without retaining history.

| Member | Contract |
| --- | --- |
| `document` | Current immutable snapshot. |
| `canUndo`, `canRedo` | Live readonly flags; both are false during a transaction. |
| `isTransactionActive` | Whether a transaction is open. |
| `commit(document)` | Records one edit, or replaces the active transaction's draft; rejects changes to the source id or dimensions. |
| `beginTransaction()` | Saves the starting snapshot and opens one transaction. Returns the current document. |
| `commitTransaction()` | Records the final draft as one undo step and returns it. Unchanged final values restore the starting snapshot without recording a step or clearing redo. |
| `cancelTransaction()` | Restores the starting snapshot and preserves both stacks. |
| `undo()` | Restores the previous snapshot, or returns the current snapshot if unavailable. Throws during a transaction. |
| `redo()` | Restores the next snapshot, or returns the current snapshot if unavailable. Throws during a transaction. |
| `reset(document = current)` | Clears both stacks and returns a validated snapshot; accepts a new source. Throws during a transaction. |

Outside a transaction, each committed edit is one undo step. A new edit after undo
discards the redo branch. Identical stored geometry, annotation data, and painter order
create no undo step and preserve redo; equality compares values, not rendered pixels.
The oldest undo snapshot is discarded when the configured limit is exceeded.

Use a transaction to group a gesture's live edits. `document` exposes the latest
validated, immutable draft immediately, while the undo and redo stacks stay intact
until the transaction is committed. Canceling restores the exact starting snapshot.
Finishing with identical stored values also restores that snapshot and preserves redo.
Only a changed final draft records a transition, subject to the configured history
limit; zero still retains no undo steps. An active transaction additionally retains
its starting snapshot; intermediate drafts are replaced rather than accumulated.

Transactions cannot nest. Beginning a second transaction, navigating history, or
resetting during a transaction throws `Error`. Committing or canceling without an
active transaction also throws. Invalid draft commits leave the transaction, draft,
and both stacks intact; the caller may continue editing or cancel explicitly.

Initialization, commits, and resets copy caller-owned objects and validate complete
documents before changing history. A rejected commit or reset leaves the current
snapshot and both stacks intact. Use `reset(newDocument)` when loading another image,
or `reset()` to clear history while retaining the current edits.

```ts
import {
  createImageDocument,
  createImageHistory,
  updateImageGeometry,
} from '@onwrite/quadro-core';

const history = createImageHistory(
  createImageDocument({ id: 'uploaded-image', width: 400, height: 300 }),
);
history.commit(updateImageGeometry(history.document, { rotation: Math.PI / 2 }));
// history.canUndo === true
const beforeRotation = history.undo();
// beforeRotation.geometry.rotation === 0; history.canRedo === true
const afterRotation = history.redo();
// afterRotation.geometry.rotation === Math.PI / 2

const savedDocument = JSON.stringify(history.document);
history.reset(); // Keep the current edits and clear undo/redo.

history.beginTransaction();
history.commit(updateImageGeometry(history.document, { rotation: 0.1 }));
history.commit(updateImageGeometry(history.document, { rotation: 0.2 }));
history.commitTransaction(); // One undo step for both live updates.
history.undo(); // Restores the document from before beginTransaction().
```

Serialize `history.document` to save edits; the controller itself is runtime state.
Viewport pan/zoom stays outside document history. Original image resources are
managed separately by the application and are not retained in these snapshots.
