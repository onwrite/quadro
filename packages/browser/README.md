# @image-editor/browser

Canvas 2D rendering and PNG export over the shared core transform plan. Its only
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

## Example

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
pnpm test
```

The browser suite checks native pixel values for cropping, mirrors, rotation, resize,
fractional coverage, crop-edge filtering, context isolation, undo/redo, and decoded
PNG output. It also verifies the HTML canvas export fallback. Chromium is the current
test browser; other browser engines have not yet been verified.
