# @onwrite/quadro-browser

Canvas 2D rendering, PNG export, and editor control over the shared core transform plan. Its only
runtime dependency is `@onwrite/quadro-core`; browser resources stay outside document
state and history. Importing the module does not access browser globals. Rendering
requires native Canvas 2D and a decoded `ImageBitmap`.

## API and ownership

`createCanvasRenderer(sourceId, imageBitmap)` binds an original image to its document
source id. The bitmap must remain open until rendering/export is finished. The caller
owns it and calls `imageBitmap.close()` when it is no longer needed.

| Member | Contract |
| --- | --- |
| `render(target, document, options = {})` | Replaces a caller-sized HTML/Offscreen canvas frame and returns the core `ImageTransformPlan`. |
| `exportPng(document)` | Resolves to a PNG `Blob` at the document's planned output size. Uses the same draw path as preview. |
| `dispose()` | Releases the derived source buffer; idempotent. Rendering/export after disposal rejects. Leaves the caller's original bitmap open. |

`CanvasTarget` is `HTMLCanvasElement | OffscreenCanvas`. Use a dedicated target:
the renderer clears its pixels and resets its drawing state, including existing
clips, filters, alpha, effects, and saved states. `render` preserves its dimensions.

`CanvasRenderOptions` contains:

- `outputToCanvas`: output-image coordinates to canvas **bitmap pixels**, default identity. Include viewport pan, zoom, and device pixel ratio here; this transform stays outside document state.
- `imageSmoothingEnabled`: default `true`; disable for nearest-neighbor pixel art scaling.
- `imageSmoothingQuality`: `low`, `medium`, or `high`, default `high`. Native browser filtering determines the exact resampling algorithm.

Source ids and intrinsic bitmap dimensions must match the document. Complete document
geometry, transforms, and options are validated before destination pixels are cleared.
Viewport matrices may collapse an axis, but all composed coefficients must be finite.
Annotation paint construction, clipping, and transformed vertices must also remain
finite; numeric failures reject before clearing a valid frame.
Native context allocation, decoding, or PNG encoding failures propagate to the caller.

## Pixel adjustments

A filter look, then exposure, brightness, contrast, and saturation apply in that order to
original source RGB before crop/geometry sampling. All stages share one linear-light pass.
Filters are described in their own section below.

Exposure is measured in stops from −2 to +2, with 0 neutral. Its linear gain is
`G = 2^exposure`. Negative stops apply that gain directly, including to white.
For positive stops, let `p = G * Y`, where `Y` is the pixel's linear luminance, and
`k = 0.75`. Below `k`, the gain is exact. Above it the exposed luminance becomes
`k + (p - k) / (1 + A * (p - k))`, where
`A = (G - 1) / ((1 - k) * (G - k))`. The shoulder joins with matching value and
slope, preserves source white at 1, and tends continuously to identity at zero
exposure. Every channel is scaled by the same luminance ratio, so a colour brightens
as much as a gray of the same luminance. If that would take its brightest channel past
white, the colour is blended toward the gray of its new luminance just far enough to
fit: it keeps its luminance and hue and fades toward white, as overexposed film does,
instead of clipping a channel or stalling. Already clipped source detail cannot be
recovered. Missing exposure in older snapshots defaults to 0.

Brightness and contrast are tone curves on perceptual lightness `L = cbrt(Y)`, where
`Y = 0.2126 * r + 0.7152 * g + 0.0722 * b` is linear luminance. Both keep black and white
fixed and give a ratio `q` of new to old lightness; every linear channel is multiplied
by `q³`, preserving linear RGB proportions. Gray ramps stay monotonic.

Brightness uses `t = brightness - 1`, from −1 to 1. Darkening uses
`q = 1 + 1.46 * t * L * (1 - L)^1.3`: the curve keeps a slope of 1 at black, so deep
shadows keep their separation, and works mostly on midtones (sRGB gray 128 becomes
82 at brightness 0). Brightening uses `q = 1 + 1.39 * t * sqrt(L) * (1 - L)^1.5`,
lifting midtones (128 becomes 178 at brightness 2) and rolling into white.
Brightness 0 is the darkest curve, not zero light.

Contrast uses `K = 6 * (contrast - 1)` in
`q = 1 + K * L * (1 - L)² * (L - P)`, an S-curve around the pivot `P` at sRGB gray 128
(approximately 0.59987). Its slope stays 1 at black and white and above 0.6 everywhere,
so contrast 2 deepens shadows without making them black and contrast 0 lightens them
without lifting black to gray. Middle gray stays where it is.

Where either curve lifts a colour (`q > 1`), its brightest linear channel `M` caps the
lift. With `Lm = cbrt(M)`, `q` is limited to the larger of the curve's own ratio at
`Lm` and `(1 + Lm) / (2 * Lm)`, which takes that channel halfway to white. Both keep
every channel at or below white, so nothing clips; for grays the cap equals `q`.
The CPU reference samples each curve once per pass into a 4,097-entry table indexed by
`sqrt(Y)`, which stays within 0.003 of a byte of these formulas; the optional GPU pass
evaluates them directly.

After all adjustments, RGB is rounded to bytes once, through an 8 × 8 ordered (Bayer)
dither. A tone that falls between two levels becomes a fine, fixed mix of both instead of a
flat band, which matters most in smooth gradients such as skies. The offset is the same for
all three channels, so it adds no colour noise, and it stays below half a level, so exact
values, black and white included, never change. The pattern follows the source image's
pixel grid in both the preview and the export, so the same image pixel is always dithered
the same way; previews that resample the image can still differ from the export by one level.

Saturation uses [Oklab](https://bottosson.github.io/posts/oklab/) to separate
perceived lightness from color. Below 1 it scales chroma directly: 0 produces
perceptual grayscale. The small gamut concavity near deep blue can make even
reduced chroma fall outside sRGB. In that case a minimal linear-RGB blend toward
the same-lightness neutral fits the color, accepting a slight perceptual shift
instead of clipping a channel or making a large chroma jump. Above 1, the boost
retains lightness and hue and is scaled by how much room the colour has: muted colors
take the full boost, so a setting of 2 doubles their chroma, and vivid colors take
smaller boosts that still grow evenly across the slider. Fully saturated boundary
colors remain unchanged. Boosts fade out smoothly below Oklab lightness 0.3 (about
sRGB gray 48), reaching none at black, so colour noise in deep shadows is not
amplified; reductions apply in full at every lightness.

The inverse Oklab conversion is cubic along a fixed lightness/hue: with the boosted
chroma `(1 + t)` times the original, each linear RGB channel is
`v + d1 * t + d2 * t² + d3 * t³`. A colour's headroom `h` is the largest `t` that keeps
every channel in [0, 1], found by halving a bracket on [0, 4] twelve times and keeping its
inside end. The boost is `t = (saturation - 1) * f(h)`, with
`f(h) = 0.9h / (1 + (0.9h)⁴)^¼`: within 0.2% of 1 for muted colours and below `0.9h` for
all, so no channel reaches the gamut edge. The GPU pass runs the same search. Gray skips
color conversion to avoid tint from round-off. This is not the CSS gamut-mapping algorithm.

All intermediate values remain floating point. Conversion back to sRGB and 8-bit
rounding happen once after the filter and all four stages. Brightness, contrast, and saturation accept finite values
from 0 to 2, with 1 neutral; exposure accepts −2 to +2 stops, with 0 neutral. Alpha is retained.
When all factors are neutral and there is no filter, the existing draw path is used. Non-neutral edits
use an isolated source-region canvas and native `ImageData`; Canvas filter support is
not required. The original bitmap is unchanged and annotations draw after adjustment,
retaining their own colors and opacity.

A shared 256-entry decoding table and interpolated 4097-entry encoding table avoid
per-pixel powers. The encoding approximation differs from the exact sRGB curve by
less than 0.005 of an 8-bit channel value. Brightness-only and contrast-only edits
bypass Oklab conversion.
The filter and all four stages traverse image pixels once, with no extra full-image adjustment buffer.
Every stage before the dither depends only on a pixel's colour, so each call keeps the result for
each colour it meets in a reused 65,536-entry table (2 MB); photos repeat colours, which makes
colour-heavy edits several times faster on them (a look on the 2000 × 1304 sample takes about 45 ms
rather than 300 to 800 ms). Output is unchanged, and the dither still applies per pixel.
Perceptual saturation and headroom compression cost more than simple RGB arithmetic.
The direct renderer processes new adjustment values synchronously; large
images can exceed a frame budget. Cached redraws avoid that processing. The controller
uses background processing as described below.

One derived buffer is cached by integer source region, all four adjustment values, and the filter.
Viewport, rotation, flip, and resize changes reuse it; changing any factor or the filter processes the original again,
avoiding cumulative rounding. Settled previews and export share this source and drawing
path. Adjustment gestures use the temporary preview sampling described below.

Exposure extends the document with a neutral default of 0; older snapshots retain
their appearance. The other neutral values are unchanged. Earlier development snapshots
with non-neutral adjustments render differently under these curves, perceptual
grayscale, and gamut reduction; there is no legacy RGB mode. Intermediate clipping
and rounding between stages have also been removed.

## Filters

A filter is a preset look applied to the original linear RGB before exposure, so
Finetune adjusts the filtered colours. Each look is a fixed recipe of these steps, in
order:

1. **White balance.** Warmth `w` scales red by `1 + 0.2w` and blue by `1 - 0.25w`,
   normalised so luminance is unchanged. A colour pushed past white fades toward white
   at the same luminance, as exposure does.
2. **Tone.** The brightness and contrast curves from Pixel adjustments, with their
   amounts `t` (−1 to 1) and `K` (−6 to 6) given directly.
3. **Colour.** Oklab chroma is multiplied by a factor: 0 gives black and white, and
   above 1 the saturation boost with its headroom bound applies. Shadow and highlight
   tints add small Oklab a/b offsets weighted by `(1 − L)²` and `L²`, so neither black
   nor white takes a cast. Reduced chroma uses the same gamut fit as saturation.
4. **Fade.** A lifted black point `f` maps each channel `v` to `f + (1 − f) v`.

Strength `s` then blends linearly in linear light from the unfiltered colour to the
full look: `v' = v + s (look(v) − v)`. Strength 0 leaves every pixel unchanged.

| Look | Warmth | Brightness | Contrast | Chroma | Tints and fade |
| --- | --- | --- | --- | --- | --- |
| `vivid` | 0 | 0.05 | 1.2 | 1.35 | — |
| `warm` | 0.75 | 0.05 | 0 | 1.08 | — |
| `cool` | −0.5 | 0 | 0.3 | 0.95 | — |
| `fade` | 0.05 | 0.08 | −1.2 | 0.8 | fade 0.016 |
| `film` | 0.2 | 0 | 0.6 | 0.85 | teal shadows, warm highlights, fade 0.015 |
| `mono` | 0 | 0 | 0.6 | 0 | — |
| `noir` | 0 | −0.25 | 3 | 0 | — |
| `dramatic` | −0.1 | −0.15 | 2.4 | 0.8 | — |

Every look keeps gray ramps ordered. The optional GPU pass evaluates the same recipe,
and native tests bound its difference from the CPU reference to one byte for every look.

## Backgrounds

A document's `background` sits behind the edited image. The image and its annotations are
drawn first, as without one, then their corners are rounded and the result is composited over
the background with its shadow. Annotations are clipped to the rounded image, transparent
pixels show the background, and the shadow follows what is visible. Only the output area is
painted, so a preview's surroundings stay transparent. A background needs one extra canvas of the
destination's size while drawing.

Backgrounds are gradients drawn from fixed recipes, not image files, so they are sharp at every
size and identical in preview and export. `renderBackgroundThumbnail(target, name)` fills a
caller-sized canvas with one, for a picker.

## Annotation drawing

Rectangle, line, path, and text nodes draw over the image in document painter order. Each node's
transform maps local geometry to output space; `outputToCanvas` then maps the result
to destination pixels. Image geometry has already remapped node transforms in the
core, so it is applied once. Viewport changes scale geometry and stroke widths without
changing document state.

Rectangle fills draw before their strokes. Rectangle outlines use miter corners and
lines use butt caps. Freehand paths draw once per node in Canvas 2D with round caps and
joins, quadratic midpoint smoothing across multi-point strokes, and a filled circle for
single-point dots, clipped to the transformed crop footprint. Stroke widths are measured in local coordinates and follow the
complete affine transform, including non-uniform scale. Paint colors use the core's
numeric RGBA values. Node opacity multiplies each paint's alpha; fills, strokes, and
overlapping nodes use normal source-over compositing.

Paints are clipped to the transformed source crop, including rotated image edges.
Nodes retained outside a crop stay hidden until the crop expands. Rectangle fills,
disjoint rectangle outline regions, and line stroke regions are clipped as vector polygons
before rasterization. This preserves fractional coverage consistently across HTML
and Offscreen canvas backends without adding canvas-sized annotation buffers. The
image retains its existing sampling and crop-coverage path. Native rasterization and
filtering still determine exact edge coverage across browser engines.

Single-line text uses native Canvas `fillText`, with the built-in sans-serif font,
left alignment, a top baseline, and explicit left-to-right base direction (Unicode
bidirectional text is laid out by the browser). Font size and position use local
coordinates and follow the complete node/viewport transform. Glyphs draw at the
destination resolution. Text near a crop edge uses a temporary CPU-backed layer at
that same resolution to keep native clip coverage consistent with PNG export;
the layer is released after compositing. Text is painted after image adjustments.

`measureAnnotationText(text, fontSize)` returns `{ x, y, width, height }` relative
to the line's top-left origin. Bounds include its advance, font-size line box, and
glyph overhang, allowing selection outlines to agree with picking. Measurement
allocates a tiny Canvas 2D context lazily, so importing the package needs no DOM.
The initial font has no loading step. Its exact metrics and glyphs can vary across
operating systems; custom fonts, multiline layout, and rich text are not supported.

## Annotation hit-testing

`hitTestAnnotation(document, point, options?)` returns the topmost painted annotation
id, or `null`. Shapes use the same clipped vector regions as rendering. Text uses
its measured line box, including spaces between glyphs, rather than individual
glyph outlines; empty/whitespace-only text is ignored. Picking text requires Canvas
2D measurement but no pixel reads. Picking never changes the document or history.

The point uses destination bitmap coordinates. Pass the same `outputToCanvas`
matrix used for preview rendering; it defaults to identity. `tolerance` defaults to
zero and measures a non-negative Euclidean distance in destination bitmap pixels,
after all transforms. This keeps the picking radius consistent under zoom,
non-uniform scale, rotation, reflection, and shear. Convert CSS pointer coordinates
to canvas bitmap coordinates before calling, accounting for the canvas display size.

```ts
import { hitTestAnnotation } from '@onwrite/quadro-browser';

const id = hitTestAnnotation(editor.state.document, canvasPoint, {
  outputToCanvas: viewport,
  tolerance: 4,
});
```

Picking includes painted boundaries, miter corners, butt caps, and curved path segments
with rounded caps, and excludes outline holes and enclosed empty path interiors. Zero-opacity nodes and zero-alpha paints are ignored; translucent
paint can be picked. It tests vector geometry rather than antialiased pixel alpha
or underlying image transparency. Nodes with no positive-area paint inside the crop
cannot be picked, even with tolerance. Tolerance may reach just outside a visible
paint's crop edge. A collapsed viewport has no painted area and returns `null`.
Legacy documents without annotations return `null`. Invalid documents, non-finite
points/transforms, negative or non-finite tolerance, and non-finite geometry or
distance arithmetic throw before any state changes.

## Crop correctness and resource lifetime

Filtering can sample pixels beyond a Canvas `drawImage` source rectangle. The renderer
copies an integer-aligned envelope of the selected crop into a temporary canvas at
natural scale, with a one-pixel border duplicating its boundary pixels. This excludes
fully unselected neighboring pixels. Integer crop bounds use `drawImage`; fractional
bounds use a bordered image pattern and a separate coverage mask. The mask uses a
CPU-backed Canvas 2D context (`willReadFrequently`) at the destination's exact pixel
dimensions, then composites once with `destination-in`. This avoids Chromium's GPU
undercoverage of thin rectangles and inconsistent native clip rounding, including
for translucent pixels. The mask is released after the image pass, before annotations.
It adds one temporary destination-sized buffer for fractional geometry; cached
finetune updates reuse the already-rasterized image. No image resolution is reduced.
The border prevents transparent fringes and opposite-edge filtering while the mask
avoids WebKit's expanded fractional `drawImage` crop coverage, without resampling
the crop before its final placement.
See the [Canvas sampling rules](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-drawimage).

One prepared crop envelope is retained and reused while its pixel bounds remain the
same, including across viewport, flip, rotation, and output-size changes. A changed
envelope replaces the buffer; `dispose` frees it. The full-source case draws directly
from the original bitmap. Image pixels and document snapshots are never modified.
The application manages original bitmap lifetime separately from these derived buffers.

PNG export uses `OffscreenCanvas.convertToBlob` where available, with native HTML
canvas encoding as the fallback. Export creates and releases its own canvas; viewport
options affect preview only. PNG contains the rendered raster and its transparency;
original file metadata is not copied. Source loading and decoding belong to the
application, including any cross-origin permissions needed by native canvas export.
Browser-specific canvas size/memory limits still apply.
Native conversion between premultiplied canvas pixels and PNG can quantize RGB for
translucent pixels; a decoded PNG need not reproduce every preview byte exactly.
The [Canvas alpha rules](https://html.spec.whatwg.org/multipage/canvas.html#premultiplied-alpha-and-the-2d-rendering-context)
describe this precision limit. Tests compare equivalent native PNG round trips while
keeping alpha and opaque reference colors exact.

## Editor controller

`createEditorController(document, imageBitmap, options = {})` coordinates the
document, bounded history, and its own renderer. The initial source dimensions must
match the bitmap. It has no framework imports, and never loads or closes the original
image. Create another controller to edit a different source.

Annotation nodes in the document are preserved and remapped with geometry edits and
restored by undo/redo. Preview and PNG use the same image and annotation drawing path.

| Member | Contract |
| --- | --- |
| `state` | Stable, immutable `EditorState` with `document`, `canUndo`, `canRedo`, `isTransactionActive`, `selectedAnnotationId`, and `isDraggingAnnotation`. Replaced by document, history, or interaction changes; readable after disposal. |
| `updateGeometry(patch)` | Validates renderable geometry, applies the edit, and returns its state snapshot. |
| `updateAdjustments(patch)` | Applies validated pixel adjustments as one edit, or updates an active transaction. |
| `updateFilter(filter)` | Applies a validated filter look, or removes it with `null`, as one edit, or updates an active transaction. |
| `updateBackground(background)` | Places the image on a validated background, or removes it with `null`, as one edit, or updates an active transaction. Within a transaction, each value starts from the document as it was before the first background change, so live padding never accumulates rounding. |
| `addAnnotation(node)` | Appends a complete node. |
| `updateAnnotation(node)` | Replaces the complete node matching its id, retaining painter position. |
| `removeAnnotation(id)` | Removes a node. |
| `reorderAnnotation(id, index)` | Moves a node to its final zero-based painter index. |
| `selectAnnotation(id)` | Selects an existing annotation, or clears selection with `null`. Does not edit the document or history. |
| `beginAnnotationDrag(point, options = {})` | Hit-tests, selects the topmost annotation, and opens a move transaction. A miss clears selection and opens no transaction. |
| `updateAnnotationDrag(point)` | Moves the picked annotation using the original node and the viewport captured at drag start. |
| `beginTransaction()` | Opens one group of live edits and returns its active state snapshot. Nested transactions throw. |
| `commitTransaction()` | Records the final draft as one undo step and closes the transaction. Identical final values add no step and preserve redo. |
| `cancelTransaction()` | Restores the starting document, preserves its history, and closes the transaction. |
| `undo()` / `redo()` | Moves through history and returns the resulting snapshot. Unavailable steps are no-ops; calls during a transaction throw. |
| `revert()` | Restores full source geometry, neutral adjustments, no filter, no background, and no annotations as one undo step, or updates an active transaction. Clears selection. An unchanged document preserves redo. Resolve annotation drags before calling. |
| `subscribe(listener)` | Synchronous change notifications with immutable snapshots; returns an idempotent unsubscribe function. Does not emit the initial state. |
| `setPreview(target, previewOptions = {})` | Attaches/replaces a caller-sized HTML/Offscreen canvas and schedules a draw. Copies supported render options and all six viewport coefficients, including from a native `DOMMatrix`. `uncropped: true` (`PreviewOptions`) draws the whole image as if uncropped and at natural size, with orientation, pixel edits, and anchored annotations but no background; `outputToCanvas` then maps that uncropped output, as a crop tool needs. The document and export keep the crop. Pass `null` to detach and cancel pending work. |
| `renderFilterThumbnail(target, filter)` | Draws the current image with `filter` (or none) into a small caller-sized canvas, scaled to cover it and centred, for a look's thumbnail. Uses the current geometry and adjustments, leaves out annotations and any background, and changes no state. Uses its own small cache, so it never evicts the preview's. |
| `exportPng()` | Exports the document snapshot at invocation. Independent of viewport settings and pending preview frames. |
| `dispose()` | Silently cancels active drafts and pending draws, removes subscribers, and disposes the renderer. Idempotent; subsequent commands throw/reject. Leaves the caller's canvas and bitmap intact. |

`EditorControllerOptions` accepts `maxUndoSteps` (default `100`, `0` disables undo
retention) and `onError(error)` for preview or subscriber failures. Without a handler,
failures use browser error reporting. Errors thrown by the error handler are also
reported to the browser. A subscriber failure does not prevent other subscribers
from receiving the change. Nested edits are notified in commit order; each command
returns its own snapshot even if a subscriber makes a later edit.

Unchanged stored geometry and annotations preserve the state object and redo history
and emit nothing, including no-op replacements and reordering.
Invalid model edits throw before changing state, history, notifications, or scheduled work.
Each geometry or annotation change is a separate undo step unless a transaction is active.
Annotation commands use the core model's validation: ids must exist for replacement,
removal, and reordering; added ids must be unique and indices must be in range.

### Background processing

The controller lazily creates a module Web Worker for previews and exports with
non-neutral adjustments or a filter. The worker owns a private bitmap clone and uses the same Canvas renderer
for source adjustment, geometry, annotation paint, and PNG encoding. Previews and exports
with all four adjustments neutral and no filter retain the synchronous draw path. No browser
resource enters the document or history, and no dependency or public API is needed.

Only one adjusted preview is in flight. Further edits replace the pending request;
after completion the controller submits the newest waiting document without adding
another animation-frame delay. During an adjustment transaction, completed frames
from the same gesture may be presented while a newer value is processing. This
prevents continuous input from discarding every frame. Cancellation, geometry or
scene edits, another gesture, viewport replacement, and changed canvas dimensions
invalidate that progress. Outside adjustment gestures, older edits remain discarded.
Received preview bitmaps are closed after presentation or discard. Returning all
adjustments to neutral can redraw immediately while an older worker job finishes.
Call `setPreview` after resizing the canvas to request a frame at its new dimensions.

Adjustment transactions cache the visible, unadjusted image at the destination
canvas's exact pixel dimensions, including display density. Each value processes
a fresh view of those original pixels; repeated input avoids source readback and large
allocations. The cache is rebuilt when geometry, viewport, target dimensions, or
smoothing change. Zoom processes only the visible canvas rather than a larger
source proxy. Annotations are composited afterward in output coordinates.
There is no reduced-resolution image stretched over the preview during a drag.
For canvases of at least 262,144 pixels, an optional native WebGL2 pass applies the
same color equations at exact destination resolution. Only the adjustment kernel
uses WebGL; Canvas 2D still samples geometry and composites annotations. The shader
shares the CPU sRGB transfer tables and uses full-precision fragment arithmetic.
Native tests bound opaque RGB differences to one byte; alpha is exact, with at most
one byte of premultiplied RGB difference after browser canvas conversion. This is
preview precision, not a different adjustment algorithm.

GPU creation requests `failIfMajorPerformanceCaveat` so browsers can decline slow
software contexts; identified SwiftShader contexts are also declined after measured
regressions on simpler controls. Unavailable WebGL2, insufficient limits, initialization failure,
or context loss falls back to the existing CPU pass without changing resolution.
Context loss is checked on every update, and that update recomputes from the
unadjusted pixels. GPU resources are released on cache replacement or disposal;
failed contexts are not repeatedly recreated by the same renderer. Small canvases
use CPU directly. No runtime dependency, document field, or public API is added.
See `packages/browser/bench/README.md` in the repository for the measured rationale
and benchmark instructions; benchmarks are excluded from the published SDK.

The worker and latest-value coalescing keep adjustment work off the UI thread.
Intermediate colors remain approximate: resampling before a nonlinear color
adjustment can change pixels. After commit the controller presents the final slider
value promptly, then refines from the original at source quality. Cancellation
restores the starting document at source quality. PNG exports and direct renderer
calls always use the original, independently of any pending proxy or refinement.
The synchronous fallback follows the same temporary-preview/refinement policy.

Disposal terminates background processing after any already-started PNG exports settle.
Those exports retain the document captured at invocation, including when cancellation
or a replacement controller follows. Keep the caller's original bitmap open until
pending exports finish, as with direct rendering.

Consumers should bundle the standard `new Worker(new URL(..., import.meta.url))`
entry and deploy its generated asset alongside the SDK bundle; the example's Vite
build does this automatically. If Worker/OffscreenCanvas is unavailable, worker creation
is blocked, or its module fails to load or initialize, the controller falls back to
the synchronous renderer. A host's worker policy must allow its generated module asset
to use background processing. The fallback preserves pixels but can block interaction
while processing large images. Operation errors still reach `onError` or reject export.

### Gesture transactions

Use `beginTransaction()` at the start of a gesture, apply normal geometry or
annotation commands as it moves, then call `commitTransaction()` on completion or
`cancelTransaction()` on cancellation. The controller does not attach pointer events.
Transactions may group multiple commands and annotation nodes.

The latest draft remains available through `state.document`, subscriptions, preview,
hit-testing, and PNG export. `isTransactionActive` is true and `canUndo`/`canRedo` are
false until the transaction ends. Only a changed final draft adds an undo step and
clears redo. Canceling or committing identical final stored values restores the
exact starting document and preserves the pre-existing undo/redo branch.

Begin, commit, and cancel publish state changes even when the document reference
stays the same, so controls can follow the transaction flags. Metadata-only changes
do not schedule redundant preview frames. Draft changes and cancellation redraws
use the existing animation-frame coalescing. Invalid edits leave the active draft
and transaction intact. Commit/cancel without an active transaction, nested begins,
and undo/redo during a transaction throw `Error`.

```ts
editor.beginTransaction();
editor.updateGeometry({ rotation: 0.1 });
editor.updateGeometry({ rotation: 0.2 });
editor.commitTransaction(); // One undo step for the gesture.
editor.undo(); // Restores geometry and annotations from before the gesture.
```

Disposal silently restores an unfinished transaction's starting document before
releasing resources; its final state remains readable. An export already encoding
keeps the draft snapshot captured when it was invoked and may finish after cancel
or disposal. Transaction state is runtime metadata and is never serialized into
the image document.

### Annotation selection and dragging

Selection is runtime controller state. `selectAnnotation(id)` accepts an existing
id or `null`; missing ids throw `RangeError`. Selection changes publish snapshots
without changing the document, undo/redo, or preview pixels. Repeated selection is
a no-op. A selected id stays selected across geometry changes and history navigation
while it exists in the document, even if the crop hides it. Removing that id or
restoring a document without it clears selection. Undoing a removal restores the
node with no automatic selection restoration.

`beginAnnotationDrag` uses the hit-test point/options contract: canvas bitmap
coordinates, an `outputToCanvas` matrix defaulting to identity, and a non-negative
pixel tolerance defaulting to zero. Pass the same transform used for preview. The
viewport must have a finite inverse. A hit selects the topmost painted node and
opens its transaction; an empty click clears selection without adding history.
Finish with `commitTransaction()` or `cancelTransaction()`. A click without movement
or a drag returning to its exact original stored values adds no undo step and
preserves redo. Canceling restores the starting document and retains the picked id.

Movement maps canvas displacement through the captured viewport's inverse linear
transform, then translates the original node in output space. Each update starts
from that original node, preserving its rotation, scale, shear, local geometry,
and styling. Preview and export use the live draft as usual; the whole move is one
undo step. Point and viewport inputs are copied, including native `DOMMatrix`
coefficients. Finish or cancel a drag before changing the preview viewport or the
mapping from CSS coordinates to canvas bitmap coordinates.

```ts
const started = editor.beginAnnotationDrag(canvasPoint, {
  outputToCanvas: viewport,
  tolerance: 4,
});
if (started.isDraggingAnnotation) {
  editor.updateAnnotationDrag(nextCanvasPoint); // Repeat as the pointer moves.
  editor.commitTransaction(); // Or cancelTransaction() to abort.
}
```

While a drag is active, unrelated geometry/annotation edits and selection changes
throw `Error`; commit or cancel first. Starting a drag inside another transaction
also throws, so it cannot take ownership of an application's existing group.
Updating without an active drag throws. Invalid points, non-invertible viewports,
and numeric overflow throw before changing the current selection or draft.
Subscribers may finish a drag, with the existing ordered notification behavior.
Disposal cancels an unfinished move and clears the drag flag; the starting document
and its surviving selected id remain readable. The controller stays headless.
The optional binding below supplies pointer events; selection outlines and
resize/rotation handles belong to the host UI. The `@onwrite/quadro` package
provides selection outlines, rectangle corner handles, and line endpoint handles
through ordinary controller transactions. The repository's `examples/vanilla`
demonstrates embedding that UI. Handles stay outside rendering and export.

### Native pointer bindings

`bindAnnotationPointerEvents(canvas, editor, options?)` connects a visible HTML
canvas to selection and dragging. It does not attach a preview or own the editor,
canvas, or original bitmap. Bind once per canvas and dispose the binding before
disposing its editor. It returns an immutable object with `cancel()` and
idempotent `dispose()` methods; both cancel only the binding's current gesture.
An idle binding leaves application-owned transactions alone.

```ts
import { bindAnnotationPointerEvents } from '@onwrite/quadro-browser';

editor.setPreview(preview, { outputToCanvas: viewport });
const pointers = bindAnnotationPointerEvents(preview, editor, {
  getOutputToCanvas: () => viewport,
  tolerance: 4,
  onError: (error) => console.error(error),
});

// Before changing the viewport or replacing the integration:
pointers.cancel();
// On teardown:
pointers.dispose();
editor.dispose();
```

`getOutputToCanvas` defaults to identity and must return the same transform used
for preview. Its coefficients are copied, including from native `DOMMatrix` values.
`tolerance` is measured in canvas bitmap pixels, as in `hitTestAnnotation`, and
defaults to zero. The adapter converts client coordinates through the canvas
content box, accounting for borders, padding, CSS sizing, positive axis-aligned
CSS scaling, and differing CSS/backing bitmap dimensions. The canvas must use
`object-fit: fill`. CSS rotation, skew, reflection, and perspective on the canvas
or its ancestors are rejected; put image orientation in the SDK viewport instead.

The binding handles one primary pointer with the main button/contact. Other
pointers, secondary buttons, prevented pointer-down events, and pre-existing
transactions are ignored. A hit captures the pointer, so dragging continues outside
the canvas. Pointer release applies its final coordinates before committing one
undo step. Empty clicks clear selection without opening a transaction. Browser
pointer cancellation, lost capture, Escape, window blur, or loss of the main button
cancel the gesture and preserve redo. Escape cancels even when the page has already
prevented its default, as dialog libraries do to stay open. These follow the native
[Pointer Events capture lifecycle](https://www.w3.org/TR/pointerevents3/#pointercapture).
Capture loss is handled on the canvas itself, including inside shadow roots;
document-retargeted loss after canvas removal also cancels. Ancestor transform
validation follows slots and shadow hosts.

A change in canvas layout, backing dimensions, or viewport cancels at the next
pointer move/release rather than applying a jump. `cancel()` lets the host abort
immediately before changing layout or the viewport. External controller completion
releases the binding's pointer ownership; a later pointer release cannot finalize
an application's replacement transaction. Invalid geometry or capture failures
roll back an owned drag and call `onError`; without a handler, errors use browser
error reporting. Errors thrown by the handler are also reported to the browser.

The binding sets inline `touch-action: none !important` while attached, so touch
input can move annotations without browser panning. Disposal removes its listeners,
cancels its drag, releases capture, and restores the prior inline touch-action value
and priority if the host has not changed it. Selection remains runtime state;
pointer bindings add no data to saved image documents.

Attaching a preview schedules its first frame. Edits and undo/redo coalesce into
at most one pending animation frame, which draws the latest document, target, and
viewport options. The controller does not resize the canvas. Call `setPreview` again
after resizing it or changing viewport settings; these changes do not enter history
or emit document notifications. Preview requires native animation frame support;
editing and PNG export can be used without attaching a preview.

Preview failures are asynchronous and leave committed document state intact. Correct
the target/options and call `setPreview` again to retry. Disposal cancels pending
previews; an export already encoding can finish. Wait for exports before closing the
caller-owned bitmap.

In this example, `sourceFile`, `preview`, `undoButton`, and `redoButton` are provided
by the application.

```ts
import { createImageDocument, identityMatrix } from '@onwrite/quadro-core';
import { createEditorController } from '@onwrite/quadro-browser';

const bitmap = await createImageBitmap(sourceFile);
const document = createImageDocument({
  id: 'uploaded-image', width: bitmap.width, height: bitmap.height,
});
const editor = createEditorController(document, bitmap, {
  onError: (error) => console.error(error),
});
const unsubscribe = editor.subscribe((state) => {
  undoButton.disabled = !state.canUndo;
  redoButton.disabled = !state.canRedo;
});
preview.width = bitmap.width;
preview.height = bitmap.height;
editor.setPreview(preview);
editor.addAnnotation({
  type: 'rectangle', id: 'highlight',
  rect: { x: 10, y: 10, width: 40, height: 20 },
  transform: identityMatrix(), opacity: 1,
  fill: { r: 255, g: 200, b: 0, a: 0.5 }, stroke: null,
});
editor.updateGeometry({ flipX: true });
editor.undo();
editor.redo();
const png = await editor.exportPng();

unsubscribe();
editor.dispose();
bitmap.close();
```

## Direct renderer example

```ts
import {
  createImageDocument,
  multiplyMatrices,
  planImageTransform,
  scaleMatrix,
  translationMatrix,
  updateImageGeometry,
} from '@onwrite/quadro-core';
import { createCanvasRenderer } from '@onwrite/quadro-browser';

// sourceFile is a File/Blob supplied by the application; preview is its HTML canvas.
const bitmap = await createImageBitmap(sourceFile);
const original = createImageDocument({
  id: 'uploaded-image', width: bitmap.width, height: bitmap.height,
});
const edited = updateImageGeometry(original, { rotation: Math.PI / 2 });
const renderer = createCanvasRenderer(original.source.id, bitmap);
const plan = planImageTransform(edited);

preview.width = plan.outputSize.width;
preview.height = plan.outputSize.height;
renderer.render(preview, edited); // 1:1 output preview.

// A separate viewport transform can display the same output with pan and zoom.
renderer.render(preview, edited, {
  outputToCanvas: multiplyMatrices(translationMatrix(20, 30), scaleMatrix(0.5)),
  imageSmoothingQuality: 'medium',
});
const png = await renderer.exportPng(edited); // Viewport pan/zoom do not affect export.

renderer.dispose();
bitmap.close(); // Caller-owned original, after pending exports finish.
```

## Tests

From the workspace root:

```sh
pnpm install
pnpm test:browser:install
pnpm check
```

The browser suite checks native pixel values for exposure/brightness/contrast/saturation, highlight roll-off, perceptual grayscale,
stage ordering and rounding,
cropping, mirrors, rotation, resize,
fractional coverage, crop-edge filtering, context isolation, undo/redo, and decoded
PNG output. It also verifies the HTML canvas export fallback. The complete SDK browser
suite runs in Chromium, Firefox, and WebKit using the engines pinned by Playwright.
This checks those desktop test builds; it does not establish support for every browser
version or mobile device. Controller tests use
native canvas pixels with controlled animation timing to check notification/history
consistency, coalesced previews, export snapshots, failure recovery, and disposal.
Real-worker tests compare settled preview/decoded PNG pixels with direct rendering
and hold frame delivery to check gesture progress, final-value feedback/refinement,
latest-request coalescing, cancellation, target replacement,
bitmap cleanup, exports surviving disposal, and synchronous fallback. Interactive
renderer tests cover fine-detail retention, zoom/resizing, fractional/rotated crops, alpha, annotation
coordinates, unadjusted source reuse, exact source-quality PNG export, and one raster drawn
into several targets with different edits, as filter thumbnails do.
GPU tests compare color ramps, random colors, gamut boundaries, combined controls,
every filter look, all alpha levels, and context loss against the CPU reference.
Filter tests check exact pixels at strength 0, blending by strength, ordered gray ramps
for every look, the filter-before-Finetune order, and preview/PNG agreement. Renderer tests check
same-frame CPU recovery when GPU access is unavailable or lost.
Transaction tests cover grouped geometry/scene/adjustment edits, cancellation, no-op groups,
redo preservation, subscriber ordering, live draft pixels, and disposal.
Interaction tests cover runtime selection, transformed moves, copied inputs,
no-op gestures, edit ownership, cancellation, history, and preview/PNG pixels.
Pointer tests use real browser mouse input and capture to check CSS/bitmap
coordinates, outside-canvas moves, final release coordinates, cancellation,
transaction ownership, layout changes, and binding disposal.
Annotation tests cover painter order, alpha, transformed line strokes, cropped
outlines and holes, remapped geometry, fractional/rotated clipping, decoded PNGs,
and controller annotation commands.
Hit-testing tests cover visible paint, painter order, transformed stroke regions,
viewport distance, crop visibility, numeric validation, and agreement with opaque
rendered pixels away from antialiased boundaries.
