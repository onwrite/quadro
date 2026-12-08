# Integrating Quadro

The UI is an ES module with no framework dependency or separate stylesheet. Use a
modern browser application and a bundler that supports module workers expressed as
`new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' })`.
The repository validates Vite using installed package archives as well as workspace
dependencies. Other bundlers need their own worker-asset check.

Quadro is the editor; onwrite is the organization behind it. The complete editor is
`@onwrite/quadro`. Install it with `pnpm add @onwrite/quadro`. To try the local playground
from this repository, run `pnpm demo` or `pnpm docs:dev`. `pnpm check:packages --keep`
creates an isolated installed consumer and production bundle for local inspection.

## Mount and export

Create a container with an explicit height. Layout follows its width, including
when embedded in a narrow panel on a wide page; the minimum editor height is 620px
(360px for a [crop dialog](#crop-dialog)).

```html
<div id="editor" style="height: 720px"></div>
```

In an application with `@onwrite/quadro` installed:

```ts
import { mountEditor } from '@onwrite/quadro';

const container = document.querySelector<HTMLElement>('#editor');
if (!container) throw new Error('Editor container is missing.');

const pendingDownloads = new Map<string, number>();
const editor = mountEditor(container, {
  onExport({ blob, filename }) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    // Keep the URL alive while the browser starts the download.
    pendingDownloads.set(url, window.setTimeout(() => {
      URL.revokeObjectURL(url);
      pendingDownloads.delete(url);
    }, 60_000));
  },
});

// Call from your host's unmount/dispose lifecycle.
function disposeEditor() {
  editor.destroy();
  for (const [url, timer] of pendingDownloads) {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
  }
  pendingDownloads.clear();
}
```

Pass `layout: 'stage'` to put the tools in a column left of the image and the active tool's
controls in a strip under it; the default `'panel'` keeps tools and controls in one panel
beside the image. Containers narrower than 900px use compact layouts either way.

Open image works immediately. The required `onExport` callback receives a PNG Blob
and a suggested filename. It may instead upload/store the Blob and return a
promise; Done remains busy until the promise settles. Rejections are shown in the
editor, which permits retry. The SDK does not upload files or start downloads itself.
The repository's `examples/vanilla/src/app.ts` is a working download example.

## Load an image from the host

```ts
// file is a File selected by your application; a Blob or HTMLCanvasElement also works.
await editor.loadImage(file);
```

`loadImage` snapshots a canvas and does not modify the supplied source. A decode
failure rejects while retaining the existing image and edits. Only the latest
overlapping request may replace the image. Superseded requests resolve without
installation. A name can be supplied as the second argument for Blob/canvas sources.

For remote images, fetch a Blob under your application's normal CORS permissions
before calling `loadImage`. URL strings are not accepted. The UI owns its decoded
bitmaps; the host owns its original inputs and any URLs it creates.

Destroy the editor when its host is removed. Destruction is idempotent and preserves
the container's other children. It closes resources and suppresses unfinished export
callbacks; a callback already invoked belongs to the host and can finish normally.
An editor must be mounted in the browser. Importing its entry point is safe without
a DOM, but mounting and calling the browser rendering APIs require browser globals.

## Editor dialog

To open an uploaded image in the full editor, in a dialog that covers the page, mount the
editor in the dialog with `onClose`, load the image yourself, and upload from `onExport`:

```ts
const editor = mountEditor(dialogBody, {
  labels, // optional: translations of any of the editor's strings
  onClose() {
    closeDialog();
  },
  async onExport({ blob, filename }) {
    await upload(blob, filename); // Done shows Exporting… until this settles.
    closeDialog();
  },
});
await editor.loadImage(file);
// When the dialog closes, however it closes:
editor.destroy();
```

`onClose` puts a Close button at the start of the top bar, where Open would be, and calls your
function, with no arguments, when it is pressed. Closing the dialog, or asking first, is yours
to do; the editor does not unmount itself. With `onClose` the editor does not open dropped or
pasted files: the image is the one you load. It works with or without `cropOnly`.

Give `dialogBody` the whole viewport, for example `position: fixed; inset: 0`. The editor
needs at least 620px of height; on a shorter screen, such as a phone held sideways, it runs
past the bottom of the dialog.

Keep the dialog from closing on Escape. The editor uses Escape to cancel a drag, stop
drawing, and leave text editing, and a dialog that also closes on Escape discards the edits.
For a native `<dialog>`, call `preventDefault()` in its `cancel` event. For a dialog
component, prevent Escape's default in its Escape callback, such as Radix's
`onEscapeKeyDown={event => event.preventDefault()}`. The editor still handles Escape when
the page prevented its default first.

## Crop dialog

To crop an image before your application uploads it, mount a crop-only editor in the dialog's
body, load the image yourself, and upload from `onExport`:

```ts
import { mountEditor } from '@onwrite/quadro';
import type { ImageEditorCropPreset, ImageEditorLabels } from '@onwrite/quadro';

const cropPresets: ImageEditorCropPreset[] = [
  { label: 'Original', ratio: 'original' }, // The first preset is where each image opens.
  { label: '1.91:1', ratio: 1200 / 630 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '1:1', ratio: 1 },
];
const labels: Partial<ImageEditorLabels> = {
  done: 'Crop & upload',
  doneLabel: 'Crop and upload the image',
  doneTitle: 'Crop and upload the image',
};

const editor = mountEditor(dialogBody, {
  cropOnly: true,
  cropPresets,
  labels,
  async onExport({ blob, filename }) {
    await upload(blob, filename); // Done shows Exporting… until this settles.
    closeDialog();
  },
});
await editor.loadImage(file);
// When the dialog closes, however it closes:
editor.destroy();
```

Give `dialogBody` a height, such as `min(70vh, 560px)`; the editor needs at least 360px and
uses one layout at every width. It shows the image with its crop frame, a strip of rotate,
flip, and preset buttons, and a top bar with Revert, Undo/Redo, and Done. It does not open
dropped or pasted files. Done is the editor's export action; rename it with `labels` rather
than adding a separate button. A rejected upload promise shows its message in the editor and
leaves Done ready to retry.

The crop frame works with a mouse, one-finger touch, and the keyboard: Tab reaches the frame,
arrow keys move it, Shift with arrow keys resizes it, and Escape cancels a move or resize while its keys are held.
Rotate and flip are ordinary buttons. Translate the editor by passing every key you need in
`labels`; the [UI README](README.md#labels) lists them all with their English text.

## Browser requirements and limits

Use HTTPS or localhost: the UI uses `crypto.randomUUID`, which requires a secure
context. It also requires Canvas 2D, `createImageBitmap`, Shadow DOM, ResizeObserver,
Pointer Events, CSS container queries and container units, and the native Popover API.
No polyfills are bundled. The current automated SDK/UI matrix is the desktop
Chromium, Firefox, and WebKit builds pinned by Playwright in the lockfile. It does
not establish a minimum supported browser version or real-device mobile support.

Workers, OffscreenCanvas, and WebGL2 are optional accelerations. If the worker cannot
initialize or a GPU context is unavailable/lost, rendering uses Canvas 2D/CPU. Permit
the bundled worker asset under the host's worker CSP to use background processing.
The UI injects a native style element into its Shadow DOM; a CSP that rejects inline
styles needs separate integration validation. There is currently no style nonce API.

The first release exports a single PNG, with transparency. Original file metadata
and animation are not preserved. The filter and adjustment pipeline uses 8-bit sRGB pixels;
RAW/HDR processing and color-profile-preserving export are outside this release.
Supported input formats and maximum image/output sizes depend on the browser's
decoder and canvas/memory limits. Very large images can exhaust browser resources.
Text is single-line built-in sans-serif, so font metrics can differ across systems.

## Lower-level APIs

Use `@onwrite/quadro-core` for immutable, serializable documents, geometry, and history;
it has no DOM or runtime dependencies. Use `@onwrite/quadro-browser` for your own UI,
Canvas rendering, controllers, selection, and pointer bindings. Original bitmaps are
caller-owned at this layer, unlike `mountEditor`'s internally decoded bitmaps.
Import public package entry points; internal source/dist paths are not exports.

See the [UI API](README.md) and the READMEs included in `@onwrite/quadro-browser`
and `@onwrite/quadro-core` for full contracts and coordinate conventions.
