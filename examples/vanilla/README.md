# Vanilla TypeScript demo

A small host for the framework-independent `@image-editor/ui` package. The editor
controls and lifecycle live in that reusable package; this private example supplies
page content, a generated sample, and PNG downloads.

From the workspace root:

```sh
pnpm install
pnpm demo
```

Open the local address printed by Vite (normally `http://127.0.0.1:5173`). The command
builds the core, browser, and UI packages first. Changes to the demo reload automatically; restart
the command after changing SDK source to rebuild its package exports.

The generated sample works immediately, with no network requests or external image
assets. Open a local image and use the orientation controls to rotate it left/right
in 90° steps or flip it horizontally/vertically as currently displayed. Each action
is one undo step. Annotations stay anchored to image content through these edits.
Add a rectangle or line and drag it on the preview.
Use Escape to cancel a move; undo/redo treats a completed move as one edit. Pick an
annotation in the list to select or remove it. A contrasting outline identifies the
selected rectangle or line on the preview. Drag a rectangle's corner handles to resize
it; Escape cancels the gesture. A completed resize is one undo step.

Choose Crop, drag its four corners to resize, or drag inside the box to move it.
The X/Y/Width/Height fields also allow exact, whole-pixel adjustments in the currently
displayed image. The box stays within the current image and has a minimum size of
one pixel. Apply crop creates one undo step; Cancel crop or Escape discards the draft
without changing the document, selection, or redo history. Undo restores a previous
crop, including content outside it. Further crops operate within the current crop.
Rotation handles and further pixel adjustments are still future work.

Brightness opens a live adjustment from 0% (black) through 100% (unchanged) to 200%.
Apply records the whole adjustment as one undo step. Cancel or Escape restores the
starting value and preserves redo. Reset returns the live draft to 100%; Apply confirms
it. An unchanged final value adds no history step. Geometry/annotation controls and
export are disabled while adjusting; zoom remains available. Replacing the image or
unmounting cancels the draft. Annotation paint colors and alpha remain unchanged.

Contrast uses the same Apply/Cancel/Reset workflow and keeps the current brightness.
Its range is 0% (mid-gray) through 100% (unchanged) to 200% (twice the distance from
mid-gray). It applies after brightness, with each stage rounded/clamped to 8 bits.
Reset changes only the active adjustment. Each completed adjustment is one undo step;
canceling or returning to the starting value preserves redo. Only one adjustment panel
can be active, while zoom remains available.

Saturation follows brightness and contrast. Its range is 0% (weighted grayscale), 100%
(unchanged), and 200% (stronger color). Gray mixes encoded RGB channels with weights
0.2126, 0.7152, and 0.0722; saturation moves each channel toward or away from that gray.
Alpha and annotation paint remain unchanged. Its Apply/Cancel/Reset controls use the
same transaction workflow. Reset saturation retains the current brightness and contrast.

Output size sets the exported width and height in positive, whole pixels. Aspect ratio
is locked by default; changing either dimension calculates the other, rounded to the
nearest pixel with a minimum of one. Uncheck the lock for independent dimensions.
Checking it again captures the current field ratio. Fields are drafts until Apply size;
Reset size restores the current crop's natural dimensions, accounting for rotation.
Each applied change is one undo step; unchanged dimensions preserve redo and automatic
sizing. Zoom and annotation edits retain a pending size draft. Opening another image
resets the fields and enables the ratio lock.

Quarter turns also swap explicitly resized dimensions. Cropping a resized image reduces
its output dimensions to the crop box size while preserving scale. A crop may therefore
cover fractional source pixels. Reset size rounds their natural dimensions up, following
the SDK's existing output planning; later crops stay inside that source region.

Fit centers the image and scales down when needed. The percentage choices measure
output pixels in CSS pixels. The preview accounts for the canvas backing resolution,
including display density changes that leave the CSS viewport unchanged;
zoom and canvas layout never change document state or exported dimensions. The image
info shows the current output dimensions and updates after geometry edits and
undo/redo. Export downloads a new PNG at full output resolution, with annotations;
quarter turns swap width and height. Original file
metadata is not copied. Local files are decoded in the browser and are not uploaded.

## Ownership and boundaries

`src/app.ts` calls `mountEditor`, loads a generated canvas with `loadImage`, and
saves each PNG received by `onExport`. It owns its sample button, download URLs,
and page teardown. The UI package owns native file input/decoding, canvas sizing,
viewport, controls, and editor teardown; the browser/core packages own document
edits, history, picking, pointer gestures, rendering, and PNG encoding.

Each editor has its own Shadow DOM and styles. The page stylesheet covers only the
example shell. Its controls and styles do not depend on the page's markup or CSS.
Responsive editor layout follows the container width. Vite remains a development
dependency for serving and bundling the example, including the browser worker;
no additional external dependencies were introduced.

See the [UI API guide](../../packages/ui/README.md) for mount/load/destroy behavior,
callback errors, source ownership, and multiple-instance isolation.

Orientation controls call `editor.updateGeometry`; the core remaps annotation
transforms and the existing renderer supplies matching preview/export pixels. Flip
buttons use displayed axes, mapping them to the core's source-axis flags according
to the current quarter turn. Rotation is normalized to four quarter-turn values.
Orientation controls are disabled during move/resize gestures. Orientation edits and
history navigation refresh the preview viewport from the planned output size while
preserving the chosen zoom. No orientation data is stored in the viewport itself.

`packages/ui/src/output-size.ts` manages the native form's draft fields, validation, and ratio lock.
It captures a ratio rather than repeatedly deriving it from rounded fields. Applied
dimensions use `editor.updateGeometry({ outputSize })`; Reset passes `null`. The core
remaps annotation transforms, including their stroke scale. Preview and PNG export
continue to render from the original bitmap. Size controls are disabled during crop
mode and annotation gestures. This uses the existing controller API without extra dependencies.

Brightness, contrast, and saturation use `editor.updateAdjustments` inside ordinary controller transactions,
with source pixels processed before annotation paint. The controller prepares adjusted
preview frames and PNG exports in a worker when supported, retaining only the latest
pending preview request. Its neutral path redraws without waiting for an older job.
The application owns the active adjustment mode and closes its transaction before
replacing or disposing the current controller. Replacement discards old preview results;
already-started exports retain their captured document until encoding finishes.
Vite bundles the worker asset for both development and production. Hosts without worker
Canvas support use the synchronous renderer.

`packages/ui/src/crop.ts` keeps a preview-only crop draft outside the document and draws the box,
thirds grid, handles, and shade in an SVG. Annotation gestures and competing edits are
disabled in crop mode. Applying maps the output rectangle through the current transform
plan into the existing source-coordinate crop, then calls `editor.updateGeometry` once.
The core preserves annotation anchoring and the renderer uses the same crop for preview
and export. Cancel does not need a history transaction. Zoom/layout/density changes or
lost pointer capture cancel the current pointer gesture while retaining crop mode and
the previous draft; Escape exits crop mode. Replacing the image discards the draft.
The crop adapter clips mapped coordinates to the current source region so rounded
natural-output padding cannot introduce previously cropped content or exceed the source.

`packages/ui/src/selection.ts` draws preview-only feedback in a separate SVG. It traces rectangle
edges and line centerlines through each annotation's transform and the preview
viewport, clipping to the image footprint. Its view box matches canvas bitmap pixels,
while non-scaling strokes keep the outline width fixed in CSS pixels. Rectangle handles
also retain a fixed screen size. Outline pointer events pass through to the canvas;
visible handles receive resize gestures. Updates follow controller selection, live drafts,
history, zoom, resizing, and display density, coalescing into animation frames alongside
the canvas preview. The overlay never edits the document or enters PNG rendering.

`packages/ui/src/resize.ts` maps corner pointer displacement through the captured inverse viewport
and annotation transform. It updates local rectangle geometry from the starting node,
keeps the opposite corner anchored, and preserves stroke styling and the node transform.
Dimensions clamp at one local unit (or the starting dimension if smaller), keeping them
positive when a corner crosses its opposite. A normal controller transaction groups the
drafts. Cancellation, lost capture, Escape, blur, replacement, and teardown restore the
starting document and preserve redo. Zoom/layout/density changes cancel before remapping.
The UI supports free corner resizing; lines retain selection and movement controls.

The current editor stays usable if a file cannot decode. When multiple loads
overlap, only the latest requested image can replace it. Reopening a file starts a
fresh document. Replaced or unmounted images are closed, including decodes that
finish late. An image used by an export remains open until that export settles.
Pointer bindings are disposed before their controller; layout/zoom changes cancel
an in-progress move before changing coordinates. Export captures the document at
the time the button is pressed, even if another image opens while encoding.

## Validation

```sh
pnpm check
```

The focused Vitest/Chromium demo tests open native image files, move annotations with
real mouse capture, exercise history, and decode downloaded PNGs to check dimensions
and pixels at different zoom levels. They also check failed loads, reopening the
same file, overlapping decodes, teardown, bitmap lifetime during export, and density
changes that cancel a drag without adding history.
Selection tests check native SVG coordinates under rotation, shear, crop, and CSS
scaling, live drag feedback, layout/density alignment, selection clearing, and identical
PNG pixels with and without selection.
Resize tests cover all four corners, final release coordinates, live drafts, transformed
coordinates, positive dimensions, no-op gestures, cancellation, history ownership,
fixed handle sizing under zoom/density, hidden-handle picking, and resized PNG pixels.
Orientation tests use an asymmetric image to compare preview and PNG corner pixels,
displayed-axis flips after rotation, refitting on quarter turns, history round trips,
and annotation anchoring, selection, and dragging after geometry changes.
Crop tests compare cropped PNG pixels with regions of the prior export after rotation
and flipping, including annotations, repeated crops, and undo/redo. Native pointer tests
check corner resizing, movement, bounds, minimum size, grab offsets, fixed handle size,
zoom/density cancellation, and unchanged history on canceled or unchanged crops.
Output size tests cover locked rounding, free dimensions, re-locking, validation, pending
drafts, no-op redo preservation, preview/PNG pixels, annotation scaling, and history.
Combined edits cover explicit-size quarter turns, cropping without stretching, natural
size reset, and repeated crops at fractional source coordinates.
Adjustment tests check brightness/contrast/saturation composition, live image pixels beneath unchanged
annotation paint, whole-edit undo/redo, Apply/Cancel/Reset, independent resets, no-op redo
preservation, and replacement/teardown.
Core, browser SDK, and UI tests run separately. The browser SDK and UI suites run
in Chromium, Firefox, and WebKit. Selection geometry and rectangle-gesture tests
live with their implementation in the UI package; its embedding tests also check
style/keyboard isolation, callback exports, and mount/load/destroy ownership. The demo integration suite remains on Chromium because its
display-density command uses the Chromium DevTools Protocol. Firefox and WebKit
production-demo smoke checks cover file loading, adjustments, undo/redo, worker loading,
and PNG downloads; automated mobile-device coverage is still future work.

`pnpm build` builds the SDKs and the static demo in `examples/vanilla/dist`.
