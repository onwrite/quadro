# Quadro — embeddable image editor

`@onwrite/quadro` mounts a ready-to-use image editor in an existing HTML element.
It uses the browser SDK for document edits, history, rendering, and PNG encoding.
Its only runtime dependencies are the workspace browser and core packages.
See the [integration guide](INTEGRATION.md) for host sizing, browser
requirements, source loading, and export ownership.

Give the editor a container with an explicit height, for example
`<div id="editor" style="height: 720px"></div>`. Its minimum height is 620px.

```ts
import { mountEditor } from '@onwrite/quadro';

const container = document.querySelector<HTMLElement>('#editor')!;
const editor = mountEditor(container, {
  onExport({ blob, filename }) {
    // The host decides how to save, upload, or otherwise use this PNG.
    console.log(filename, blob);
  },
});

// The editor's Open image control works immediately.
// When removing the editor from your application:
// editor.destroy();
```

The repository's `examples/vanilla/src/app.ts` demonstrates loading a bundled
sample photograph and downloading exports through this callback.

## Public API

| API | Behavior |
| --- | --- |
| `mountEditor(container, { onExport, layout })` | Appends one editor and returns its handle. Starts empty. The callback is required. `layout` chooses the desktop layout, `'panel'` (default) or `'stage'`; any other value throws `TypeError`. |
| `editor.loadImage(source, name?)` | Decodes a `Blob` (including `File`) or snapshots an `HTMLCanvasElement` into a private bitmap. Replaces the current document on success. |
| `editor.destroy()` | Cancels drafts, disposes the controller and bindings, disconnects layout observation, removes listeners, and removes only its own editor element. Idempotent. |

`loadImage` uses a File's name by default, or `image` for other sources. An explicit
name overrides it. The returned promise resolves when the image is installed;
the preview is scheduled for the next animation frame. Decode failures reject and
show a message while retaining the existing image and edits. With overlapping
loads, only the latest requested image may replace the current document. Superseded
or destroyed pending loads close their decoded bitmap and resolve without installation.
Calls made after destruction reject.

`onExport` receives `{ blob, filename }`, where `blob` contains the edited PNG at
full output resolution and `filename` is derived from the captured source name.
It may return a promise; Done stays disabled until that promise settles. A thrown
error or rejected promise appears in the editor's status message and permits retry.
Image replacement does not change an already-started export. Destruction suppresses
callbacks for PNGs that have not finished encoding; a callback already invoked may
finish normally. The host owns any object URLs or download elements it creates.

Only `mountEditor` and the `ImageEditor`, `ImageEditorOptions`, and `ImageEditorExport`
types are public exports. The controller and document APIs remain in their respective
SDK packages.

## Isolation and ownership

Each mount creates an ordinary element with an open Shadow DOM. Controls, IDs,
inline styles, and Escape handling are local to that editor. Existing container
children are preserved. The stylesheet and markup are included as JavaScript
strings, so no CSS loader, framework, or bundler-specific source import is required.
The shadow stylesheet uses a native `<style>` element, subject to the host's style CSP.
The layout responds to the editor's container width, including narrow embeds in a
wide page. Give the container its desired width and height; the editor has a minimum
height of 620px. The tool rail moves below the image on narrow containers.

The UI owns decoded bitmaps and closes them on replacement or destruction. A source
still used by an export remains alive until that export settles. Late worker frames
and decodes cannot update a destroyed editor. The supplied File, Blob, or canvas
remains owned by the caller. Original image pixels, document state, viewport mapping,
and selection follow the existing SDK's ownership rules.

Included controls cover file loading, crop with aspect-ratio presets, quarter-turn rotation, flips, output size,
exposure/brightness/contrast/saturation, filter looks with strength, freehand Sharpie/rectangle/line/text annotations, selection, dragging,
rectangle resizing, compare original, zoom and zoomed panning, undo/redo, revert, and PNG export. Demo branding, sample imagery,
and saving are host responsibilities. Framework adapters and theme configuration
are outside this first UI package.

## Tool layout

An opened image starts in Crop, with its handles ready; Finetune contains brightness, contrast,
saturation, and exposure; Filters contains the looks and their strength; Annotate contains
shape and selection controls; Resize contains output dimensions. The selected tool uses `aria-pressed`; only its panel is visible.
There are no per-tool Apply or Cancel buttons.

At container widths of 900px and above, the layout follows the `layout` option. With
`'stage'`, tool buttons stack in a labelled column left of the image and the active tool's
controls sit in a fixed-height strip under it, so the image keeps one size across tools;
Crop's rotate and flip ride with its frame. With `'panel'`, the default, the image sits on the left and a 320px panel
sits on the right, under Done. The five tools are tabs on a card at the top of the panel,
and the active tool's controls show below on cards, all at once, scrolling if they do not
fit. Finetune shows all four sliders with signed values and individual undoable reset
buttons; neutral values disable their reset. Crop shows aspect-ratio presets and X, Y, width, and height
fields, and its rotate and flip buttons ride with the crop frame on the image. Annotate
defaults to Sharpie (freehand drawing) and shows Sharpie, Rectangle, Line, and Text along
with the active tool or selected object's style controls: a circular line-color ring,
line-width dropdown, and fill controls for rectangles, or text, size, and color for text.
Resize shows inline width and height fields with an aspect lock, auto-applying valid dimensions
with a live scale badge and a top-bar Natural size reset button. Filters shows Strength, disabled and showing a dash while no look
is applied, above a grid of look thumbnails. The image area keeps one size across tools.
The top bar holds Open, Revert, Compare original, history, zoom (plus Natural size while in Resize), and Done.
Below 900px, controls use the compact bottom layout. Finetune uses adjustment tabs
to reveal a slider with its reset button. Filters shows the strength slider
beside or above a horizontally scrolling strip of looks.
The same inputs and document state persist when the container crosses the breakpoint.

Moving a slider previews immediately.
Pointer release commits the entire drag as one undo step; a held keyboard key and its
repeats commit on key release. Native change events support assistive input. Switching
tools, leaving a slider, or pressing Done also finishes a pending adjustment. Escape,
lost capture, window blur, or a layout/density change during a drag cancel the unfinished
gesture. A canceled gesture stays canceled until its pointer or held key is released.
Resets change only their own adjustment and are undoable.

Filters offers Original plus eight looks: Vivid, Warm, Cool, Fade, Film, Mono, Noir, and
Dramatic. Each thumbnail shows its look at full strength on the image as currently
cropped, oriented, and finetuned, without annotations; thumbnails redraw only when those
change. Choosing a look is one undo step, and a new look keeps the current strength so
looks compare like with like; after 0% it starts at 100%, since a look at 0% shows nothing. Original removes the filter. Strength runs from 0% to
100% and follows the same slider gestures as Finetune. A look applies before Finetune,
so Finetune adjusts the filtered image.

Exposure uses a −2.00 to +2.00 EV (stops) scale, with 0.00 unchanged and 0.01-stop
steps. Positive values use smooth highlight roll-off, with bright colours fading toward
white; negative values reduce light by the requested stops. Reset exposure restores 0 without changing other controls.

For brightness, contrast, and saturation, the visible adjustment scale runs from -100 to +100 with 0 unchanged; underlying
settings remain 0 to 2. Brightness and contrast control tone curves that keep black and
white fixed and protect deep shadows, so -100 retains image detail rather than producing
black or flat gray. Contrast preserves
linear RGB proportions while shaping luminance; saturation adjusts color intensity
while retaining perceived lightness and hue with smooth compression near sRGB
limits. Saturation -100 gives perceptual grayscale.
All sliders announce signed values; exposure includes its EV unit.
Transactions stay inside the UI layer; exposure uses the existing document adjustment API.
During slider gestures, cached pixels retain the preview's display resolution,
including display density, rather than stretching a smaller image. Finishing the
gesture refines colors from the original; saved output always uses source quality.
High-density previews can use the browser adapter's optional native GPU color pass,
with full-resolution CPU fallback. Worker rendering coalesces rapid input to the
newest value. Saved output retains the Canvas 2D source-quality path.

Crop shows the whole image at natural size, oriented and edited, with the crop as a frame
over it, so a crop can always be widened again. The frame shows a rule-of-thirds grid only
while it or one of its corners is dragged. Releasing a drag, or entering a crop field,
applies the crop at once as one undo step, and the view stays where it is. A Center crop
button then appears at the frame's center; it, or Enter outside a form control, centers the
frame at the size the cropped image will have, with the rest of the image dimmed around it,
in a 180ms motion that new input or reduced motion skips. Entering Crop or changing
orientation centers the frame. Crop fields are in the whole image's natural pixels; X and Y set where the crop starts, shrinking
a frame that would no longer fit, and a value past the image's edge is limited to it with a status message,
and an explicitly resized image keeps its scale. Escape cancels the current drag and keeps
the previous frame. Leaving Crop shows the cropped image in the same place.

Resize fields auto-apply valid whole-pixel dimensions after a short debounce, or immediately on Enter
or blur. Switching tools and Done also flush valid input; invalid dimensions must be corrected or discarded
with Escape. The aspect lock retains its captured ratio across rounded edits. A live badge displays
the current output dimensions and scale while Resize is active, and a Natural size button appears
in the top bar beside the zoom controls to restore natural dimensions. When upscaled or zoomed
beyond the stage frame, the full image overflows smoothly behind the translucent editor chrome.
Unchanged edits preserve redo history.

The circular Revert button restores the loaded original: full
crop, natural size, no rotation or flips, neutral adjustments, and no annotations.
It cancels unfinished interactions, clears invalid field drafts, and returns the
preview to Fit and the editor to Crop. Previously committed edits remain recoverable
with one Undo.
Reverting an unchanged document preserves redo history.
The button fades when there are no image edits.

Annotate defaults to **Sharpie** (freehand drawing) whenever entered with no active
selection, and also supports rectangles, lines, and single-line text. New text opens a
native editor directly on the image. Double-click existing text, or press Enter on
the preview with text selected, to edit it again. Changes preview live. Blur, Enter,
switching tools, or Done keeps each edit as one undo step; Escape restores the value
before that edit. Native text-input undo and composition stay within the input.
Text can be moved on the image. Selected paths, text, lines, and rectangles show a small
floating Remove button; deletion is one undo step. The button follows the object
and stays inside the visible preview, flipping below it near the top edge.
With the preview focused, Left/Right cycle through objects, Home/End select the
first/last object, and Delete or Backspace removes the selection. These shortcuts
leave native text editing alone. Empty or offscreen text can still be selected
with the keyboard and opened with Enter, or edited in the Text field.

Canvas remains responsible for the text's paint; a transparent native input supplies the caret, selection,
clipboard, and composition without storing browser resources in the document.
The Text field remains available for text outside the visible image.
The selected text also exposes local font size and color. The initial font is
built-in sans-serif; font selection and multiline text are outside this slice.

Armed drawing tools and selected paths, rectangles, and lines expose a circular
line-color ring and named line-width presets sized relative to the image, with a Custom
option for exact widths in local pixels. Color chips open a dark
popup containing a saturation and brightness field, a hue slider, an opacity slider, a hex input, and palette
swatches, including transparent. The same picker edits text, stroke, and fill colors.
It supports pointer and keyboard input; each drag is one undo step (pre-draw style changes
update the armed tool without adding undo steps). Escape cancels
an unfinished color gesture and closes the popup; clicking outside closes it.
Popups stay within the viewport, including on narrow embeds.

Committed width, stroke color/opacity, and rectangle fill choices become that tool's
defaults for the next strokes or shapes in the current image. Sharpie, Line, and Rectangle
retain separate styles. Selecting an older shape, undoing an edit, or canceling a draft does not replace
these choices; only explicitly changing that setting does. Existing shapes keep their
individual styles.

Rectangles also expose fill color and a No fill checkbox; switching fill off retains its chosen color for
when it is enabled again. RGB edits preserve existing paint alpha; the opacity slider
changes that paint's alpha without changing the whole annotation's opacity. Stroke widths
must be positive and use local image coordinates, so resizing the image scales its
annotations together. Live styling uses the same field transactions as text: change,
blur, Enter, switching tools, and Done keep the edit; Escape discards its drafts.
Invalid widths restore the previous value without losing redo history. Geometry,
annotation positions, and source pixels are unchanged by styling.

Sharpie, Rectangle, and Line activate drawing tools. Hovering over the image with Sharpie
armed shows a live circular brush cursor matching the active stroke color and width;
dragging paints a smooth freehand stroke and tapping empty space with no selection paints
a round dot. For Rectangle and Line, press and drag empty image space
to preview a shape; release creates it as one undo step. The tool remains active
for more strokes or shapes. Rectangles can be drawn in any direction, with the press and release
points defining opposite corners. Escape cancels the draft and exits drawing;
pressing the active tool again, selecting an annotation with the keyboard, switching
editor tools, or Done also leaves drawing mode. Selecting another drawing tool
switches directly to it. Clicks create nothing for Rectangle or Line and preserve redo;
lines need three display pixels of length, and rectangles need three on each side.
Clicking empty image or canvas space clears selection; clicking an annotation
selects it. Dragging an existing annotation moves it as one undo step, while
the drawing tool stays active. Corner and endpoint handles still reshape it.
Canceled gestures restore the selection from before the gesture.
Drawing starts inside the image footprint and clamps to its edges, including
rotated crops. Lost capture, window blur, a viewport change, or image replacement
discards an unfinished stroke or shape. Text remains an insertion action.

Selected lines expose handles at both endpoints. Dragging one changes its length
and direction while keeping the other anchored, including after crop, rotation,
flips, and output resizing. Handles retain their display size across zoom and
display densities. Each drag is one undo step; Escape, lost pointer capture, window
blur, or a viewport change cancels it. At exact endpoint overlap, the line retains
its last valid shape rather than storing a zero-length line.

The top bar contains Open, Revert, Compare original (hold or press to preview the unedited
image), history, and preview zoom. Fit displays its calculated
percentage, while the native menu also offers fixed scales. Plus/minus step through
those scales and disable at their limits; Ctrl/Cmd+wheel zooms and Space+drag, middle-mouse
drag, or wheel pans a zoomed image. Zoom and pan never change the document. The Done
button invokes the existing PNG export callback; it does not unmount the editor.

Outline icons are selected static SVG assets from Tabler Icons, licensed under MIT;
see [third-party notices](THIRD_PARTY_NOTICES.md). No external icon runtime is required.

## Validation

Browser tests use `test/tsconfig.json` so editors discover the same TypeScript
configuration as the package's type check. Tests using native pointer commands
import them from `test/browser-commands.ts`, which includes their type declarations.

Run `pnpm check` from the workspace root. UI tests run in Chromium, Firefox, and
WebKit and cover multiple instances, style and keyboard isolation, container layout,
callback exports, failed loads, overlapping decodes, destruction/remounting, selection
geometry, rectangle gestures, and line endpoint edits. The vanilla integration suite
exercises the package's complete editing flow with native file selection, pointer
capture, density changes, and downloads in Chromium.
Native pointer/keyboard tests also cover Escape after an SVG gesture starts with
focus outside the editor.

The package emits ES modules and declarations with TypeScript. Its prepack hook builds
its workspace dependencies first. Browser workers are emitted by the browser package;
the vanilla example's production build verifies their bundling through the UI package.
