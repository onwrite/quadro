# Vanilla TypeScript demo

A small host for the framework-independent `@onwrite/quadro` package. The editor
controls and lifecycle live in that reusable package; this private example supplies
page content, a bundled sample photograph, and PNG downloads.

From the workspace root:

```sh
pnpm install
pnpm demo
```

Open the local address printed by Vite (normally `http://127.0.0.1:5173`). The command
builds the core, browser, and UI packages first. Changes to the demo reload automatically; restart
the command after changing SDK source to rebuild its package exports.

The original sample photograph is bundled locally, with no external image requests.
Its [provenance and license](src/assets/README.md) are recorded in the repo.
On desktop, the image sits on the left and the tools stack in a column at the right edge,
with the active tool's controls on cards between them; Crop's rotate and flip ride with its frame.
Add `?layout=stage` to the demo's URL for the stage layout: tools in a column on the left
and the active tool's controls in a strip under the image. Medium containers put the tools in a column left of the image
with options below it; narrow containers put a bar of tools at the bottom.
Choose Crop, Finetune, Filters, Background, Annotate, or Resize to reveal that tool's controls.
The image area keeps one size when switching tools. Smaller containers use compact
controls and adjustment tabs.
The top bar centers history and preview zoom over the image; the Done button downloads
the edited PNG. Open image is the folder button at the top left.

Open a local image and choose Crop to rotate it left/right
in 90° steps or flip it horizontally/vertically as currently displayed. Each action
is one undo step. Annotations stay anchored to image content through these edits.
Choose Annotate to add a rectangle or line and drag it on the preview.
Use Escape to cancel a move; undo/redo treats a completed move as one edit. Pick an
annotation on the image to select it, or use Left/Right with the preview focused.
A floating Remove button deletes the selection. A contrasting outline identifies the
selected object. Text is edited directly on the image. Drag a rectangle's corner handles to resize
it; Escape cancels the gesture. A completed resize is one undo step.

Choose Crop to show its handles immediately. Drag a corner to resize, or drag inside
the frame to move it. X/Y/Width/Height fields allow exact whole-pixel positioning over
the whole image. Crop always shows the whole image, so a crop can be widened again.
Releasing a drag or entering a field applies the crop as one undo step without moving the
view; the Center crop button in the frame, or Enter, centers it with the rest of the image
dimmed around it. Escape cancels only
the unfinished drag and keeps the previous frame. The original image remains unchanged;
rotation handles are future work.

Finetune opens on Brightness. Moving a slider previews immediately, and releasing it
records one undo step for the whole drag. Holding an arrow key groups its repeats
until release. Switching adjustments/tools or pressing Done keeps the result. Escape
cancels the unfinished gesture; lost capture and window blur also cancel it. There is
no per-adjustment Apply/Cancel row. More contains Reset for the selected adjustment;
that reset is immediate and undoable. Unchanged gestures preserve redo.

Brightness uses a midtone tone curve that keeps black and white fixed and deep shadows
distinct, preserving color proportions and detail at its extremes. Its displayed and accessible value runs from -100
(darkest adjustment), through 0 unchanged, to +100. It does not represent a percentage
of light. Contrast uses an S-curve that preserves color proportions, keeping black,
middle gray, and white anchored; at +100 it deepens shadows without making them black.
Its -100 setting softens contrast while retaining detail. Saturation -100 produces perceptual grayscale; positive values increase
color intensity in Oklab while preserving lightness and hue. Boosts use available
sRGB headroom gradually, so vivid colors do not hit an early hard plateau. All three sliders display and announce signed adjustment values.
Exposure uses a −2.00 to +2.00 EV scale, with 0.00 unchanged. Each stop doubles
or halves linear light below the highlight shoulder; positive values roll bright
tones and colours smoothly toward white. Reset exposure returns to 0.
Filters shows a thumbnail of the image in each look: Original, Vivid, Warm, Cool, Fade,
Film, Mono, Noir, and Dramatic. Choosing a look is one undo step and keeps the current
strength, starting at 100% when the strength was 0%. Strength, from 0% to 100%, blends the look in with the same slider gestures
as Finetune. Original removes the look.
Background places the image on a built-in background (Cobalt, Aurora, Violet, Sunset, Peach, Mint, Graphite, or Paper),
with sliders for padding, rounded corners, and shadow. None removes it.
A filter look and then the source adjustments apply in exposure/brightness/contrast/saturation order, retaining
floating-point intermediates and encoding/rounding to 8 bits once at the end.
Annotation paint and alpha are unchanged.
Slider gestures retain the display resolution, including display density, for
responsive feedback without stretching a smaller image. Source-quality colors are
refined when the gesture finishes. Done exports from the original.

Resize uses positive whole-pixel dimensions. Aspect ratio is locked by default;
changing either field calculates the other, rounded to the nearest pixel with a
minimum of one. The captured ratio survives rounding across successive edits.
Unlock for free dimensions; re-locking captures the current ratio. A valid native
change or Enter commits one size edit. Switching tools or Done also commits pending
valid text. Invalid text remains editable; Escape restores the current dimensions.
More contains Restore natural size, accounting for the current crop and rotation.
Unchanged dimensions preserve redo and automatic sizing. Opening another image
resets the fields and enables the ratio lock.

Quarter turns also swap explicitly resized dimensions. Cropping a resized image scales
its output dimensions with the crop, preserving the resize scale. Restoring natural size
returns to the crop's natural pixels.

Fit centers the image and scales down when needed. The percentage choices measure
output pixels in CSS pixels. The preview accounts for the canvas backing resolution,
including display density changes that leave the CSS viewport unchanged;
zoom and canvas layout never change document state or exported dimensions. The image
info shows the current output dimensions and updates after geometry edits and
undo/redo. Done downloads a new PNG at full output resolution, with annotations;
quarter turns swap width and height. Original file
metadata is not copied. Local files are decoded in the browser and are not uploaded.

## Ownership and boundaries

`src/app.ts` calls `mountEditor`, loads a bundled JPEG with `loadImage`, and
saves each PNG received by `onExport`. It owns its sample button, download URLs,
and page teardown. The UI package owns native file input/decoding, canvas sizing,
viewport, controls, and editor teardown; the browser/core packages own document
edits, history, picking, pointer gestures, rendering, and PNG encoding.

Each editor has its own Shadow DOM and styles. The page stylesheet covers only the
example shell. Its controls and styles do not depend on the page's markup or CSS.
Responsive editor layout follows the container width. Vite remains a development
dependency for serving and bundling the example, including the browser worker;
no additional external dependencies were introduced.

The photograph belongs only to the private demo. Vite inlines it as a data URI and
the sample helper converts it to a Blob synchronously before calling `loadImage`.
This keeps sample replacement in the same request ordering as native file loads.
The public UI package includes neither the photograph nor a sample loader.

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
continue to render from the original bitmap. Size controls are disabled during annotation gestures. This uses the existing controller API without extra dependencies.

Brightness, contrast, and saturation use `editor.updateAdjustments`, and filter strength uses `editor.updateFilter`, inside ordinary controller transactions,
with source pixels processed before annotation paint. The controller prepares adjusted
preview frames and PNG exports in a worker when supported, retaining only the latest
pending preview request. Its neutral path redraws without waiting for an older job.
The UI owns the gesture transaction: release commits it, cancellation restores it,
and replacement or teardown discards unfinished input. Replacement discards old preview results;
already-started exports retain their captured document until encoding finishes.
Vite bundles the worker asset for both development and production. Hosts without worker
Canvas support use the synchronous renderer.

`packages/ui/src/crop.ts` draws the frame, thirds grid, handles, and shade in an SVG over
the whole image, in the coordinates of the image uncropped at natural size. The editor
previews that view with the controller's `uncropped` preview option. A released gesture or
an entered field maps the frame through the transform plan and calls `editor.updateGeometry`
once; the frame then restarts from the updated document. The core preserves annotation
anchoring and the renderer uses the same crop for preview and export. Canceled crop drags
need no history transaction. Zoom/layout/density changes or lost pointer capture cancel the
current pointer gesture while retaining crop mode; Escape restores the gesture's starting frame.
Mapped crops are clipped to the source.

`packages/ui/src/selection.ts` draws preview-only feedback in a separate SVG. It traces rectangle
edges and line centerlines through each annotation's transform and the preview
viewport, clipping to the image footprint. Its view box matches canvas bitmap pixels,
while non-scaling strokes keep the outline width fixed in CSS pixels. Rectangle handles
also retain a fixed screen size. Outline pointer events pass through to the canvas;
visible handles receive resize gestures. Updates follow controller selection, live drafts,
history, zoom, resizing, and display density, coalescing into animation frames alongside
the canvas preview. The overlay never edits the document or enters PNG rendering.

`packages/ui/src/handles.ts` maps corner pointer displacement through the captured inverse viewport
and annotation transform. It updates local rectangle geometry from the starting node,
keeps the opposite corner anchored, and preserves stroke styling and the node transform.
Dimensions clamp at one local unit (or the starting dimension if smaller), keeping them
positive when a corner crosses its opposite. A normal controller transaction groups the
drafts. Cancellation, lost capture, Escape, blur, replacement, and teardown restore the
starting document and preserve redo. Zoom/layout/density changes cancel before remapping.
The UI supports free corner resizing; lines also have endpoint handles for reshaping.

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
zoom/density cancellation, and unchanged history on canceled or unchanged crops. Crop
edits apply on release or field entry, one undo step each.
Output size tests cover locked rounding, free dimensions, re-locking, validation, pending
drafts, no-op redo preservation, preview/PNG pixels, annotation scaling, and history.
Combined edits cover explicit-size quarter turns, cropping without stretching, natural
size reset, and repeated crops of a downscaled image.
Adjustment tests check brightness/contrast/saturation composition, live image pixels beneath unchanged
annotation paint, whole-edit undo/redo, release/keyboard commit boundaries, Escape, secondary resets, no-op redo
preservation, and replacement/teardown.
Core, browser SDK, and UI tests run separately, including exposure composition,
preview/export consistency, and gesture history. The browser SDK and UI suites run
in Chromium, Firefox, and WebKit. Selection geometry and rectangle-gesture tests
live with their implementation in the UI package; its embedding tests also check
style/keyboard isolation, callback exports, and mount/load/destroy ownership. The demo integration suite remains on Chromium because its
display-density command uses the Chromium DevTools Protocol. Firefox and WebKit
production-demo smoke checks cover file loading, adjustments, undo/redo, worker loading,
and PNG downloads; automated mobile-device coverage is still future work.

`pnpm build` builds the SDKs and the static demo in `examples/vanilla/dist`.
