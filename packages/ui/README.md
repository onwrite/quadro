# Embeddable editor UI

`@image-editor/ui` mounts a ready-to-use image editor in an existing HTML element.
It uses the browser SDK for document edits, history, rendering, and PNG encoding.
Its only runtime dependencies are the workspace browser and core packages.

```ts
import { mountEditor } from '@image-editor/ui';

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

The [vanilla example](../../examples/vanilla/src/app.ts) demonstrates loading a
generated canvas and downloading exports through this callback.

## Public API

| API | Behavior |
| --- | --- |
| `mountEditor(container, { onExport })` | Appends one editor and returns its handle. Starts empty. The callback is required. |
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
It may return a promise; Export stays disabled until that promise settles. A thrown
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
wide page. Give the container the desired width; the editor supplies its own height.

The UI owns decoded bitmaps and closes them on replacement or destruction. A source
still used by an export remains alive until that export settles. Late worker frames
and decodes cannot update a destroyed editor. The supplied File, Blob, or canvas
remains owned by the caller. Original image pixels, document state, viewport mapping,
and selection follow the existing SDK's ownership rules.

Included controls cover file loading, crop, quarter-turn rotation, flips, output size,
brightness/contrast/saturation, rectangle/line annotations, selection, dragging,
rectangle resizing, zoom, undo/redo, and PNG export. Demo branding, sample generation,
and saving are host responsibilities. Framework adapters and theme configuration
are outside this first UI package.

## Validation

Run `pnpm check` from the workspace root. UI tests run in Chromium, Firefox, and
WebKit and cover multiple instances, style and keyboard isolation, container layout,
callback exports, failed loads, overlapping decodes, destruction/remounting, selection
geometry, and rectangle gestures. The vanilla integration suite exercises the package's
complete editing flow with native file selection, pointer capture, density changes,
and downloads in Chromium.
Native pointer/keyboard tests also cover Escape after an SVG gesture starts with
focus outside the editor.

The package emits ES modules and declarations with TypeScript. Its prepack hook builds
its workspace dependencies first. Browser workers are emitted by the browser package;
the vanilla example's production build verifies their bundling through the UI package.
