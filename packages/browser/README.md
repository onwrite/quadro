# @image-editor/browser

Canvas 2D rendering, PNG export, and editor control over the shared core transform plan. Its only
runtime dependency is `@image-editor/core`; browser resources stay outside document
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
| `dispose()` | Releases the derived crop buffer; idempotent. Rendering/export after disposal rejects. Leaves the caller's original bitmap open. |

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
Native context allocation, decoding, or PNG encoding failures propagate to the caller.

## Crop correctness and resource lifetime

Filtering can sample pixels beyond a Canvas `drawImage` source rectangle. The renderer
copies an integer-aligned envelope of the selected crop into a temporary canvas at
natural scale, then clips the precise crop during the final draw. This excludes
fully unselected neighboring pixels and preserves fractional crop edges without
resampling them first. See the [Canvas sampling rules](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-drawimage).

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

## Editor controller

`createEditorController(document, imageBitmap, options = {})` coordinates the
document, bounded history, and its own renderer. The initial source dimensions must
match the bitmap. It has no framework imports, and never loads or closes the original
image. Create another controller to edit a different source.

Annotation nodes in the document are preserved and remapped with geometry edits and
restored by undo/redo. Preview and PNG currently render image pixels; annotation
drawing and controller annotation commands are the next milestone.

| Member | Contract |
| --- | --- |
| `state` | Stable, immutable `EditorState` with `document`, `canUndo`, and `canRedo`. Replaced only by a document/history change; readable after disposal. |
| `updateGeometry(patch)` | Validates renderable geometry, then commits one undo step and returns its state snapshot. |
| `undo()` / `redo()` | Moves through history and returns the resulting snapshot. Unavailable steps are no-ops. |
| `subscribe(listener)` | Synchronous change notifications with immutable snapshots; returns an idempotent unsubscribe function. Does not emit the initial state. |
| `setPreview(target, renderOptions = {})` | Attaches/replaces a caller-sized HTML/Offscreen canvas and schedules a draw. Copies supported options and all six viewport coefficients, including from a native `DOMMatrix`. Pass `null` to detach and cancel pending work. |
| `exportPng()` | Exports the document snapshot at invocation. Independent of viewport settings and pending preview frames. |
| `dispose()` | Cancels pending draws, removes subscribers, and disposes the renderer. Idempotent; subsequent commands throw/reject. Leaves the caller's canvas and bitmap intact. |

`EditorControllerOptions` accepts `maxUndoSteps` (default `100`, `0` disables undo
retention) and `onError(error)` for preview or subscriber failures. Without a handler,
failures use browser error reporting. Errors thrown by the error handler are also
reported to the browser. A subscriber failure does not prevent other subscribers
from receiving the change. Nested edits are notified in commit order; each command
returns its own snapshot even if a subscriber makes a later edit.

Unchanged geometry preserves the state object and redo history and emits nothing.
Invalid edits throw before changing state, history, notifications, or scheduled work.
Each geometry update is a separate undo step; gesture grouping is future work.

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
import { createImageDocument } from '@image-editor/core';
import { createEditorController } from '@image-editor/browser';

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
} from '@image-editor/core';
import { createCanvasRenderer } from '@image-editor/browser';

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

The browser suite checks native pixel values for cropping, mirrors, rotation, resize,
fractional coverage, crop-edge filtering, context isolation, undo/redo, and decoded
PNG output. It also verifies the HTML canvas export fallback. Chromium is the current
test browser; other browser engines have not yet been verified. Controller tests use
native canvas pixels with controlled animation timing to check notification/history
consistency, coalesced previews, export snapshots, failure recovery, and disposal.
