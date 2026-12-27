function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** Lightweight regex syntax highlighter with zero external dependencies. */
function highlightCode(source: string): string {
  const escaped = escapeHtml(source);
  const pattern = /(\/\/[^\n]*|&lt;!--[\s\S]*?--&gt;|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\b(?:import|from|export|const|let|type|interface|async|await|function|return|new|if|else|try|finally|void|null|true|false)\b|\b\d+(?:\.\d+)?\b)/g;
  return escaped.replace(pattern, (token) => {
    if (token.startsWith('//') || token.startsWith('&lt;!--')) return `<span class="tok-com">${token}</span>`;
    if (token.startsWith("'") || token.startsWith('"') || token.startsWith('`')) return `<span class="tok-str">${token}</span>`;
    if (/^\d/.test(token)) return `<span class="tok-num">${token}</span>`;
    return `<span class="tok-kw">${token}</span>`;
  });
}

export const copiedSnippets: string[] = [];

function codeBlock(lang: string, code: string): string {
  const trimmed = code.trim();
  const index = copiedSnippets.push(trimmed) - 1;
  return `<div class="code-block">
    <div class="code-head">
      <span class="code-lang">${lang}</span>
      <button type="button" class="copy-btn" data-copy-index="${index}">Copy</button>
    </div>
    <pre><code>${highlightCode(trimmed)}</code></pre>
  </div>`;
}

/** One API reference entry: name, signature line, one-sentence summary, then details. */
function apiItem(entry: { name: string; sig: string; summary: string; detail?: string; required?: boolean }): string {
  const required = entry.required ? '<span class="api-required">Required</span>' : '';
  const detail = entry.detail ? `<p class="api-detail">${entry.detail}</p>` : '';
  return `<div class="api-item">
      <dt><code>${entry.name}</code>${required}</dt>
      <dd>
        <p class="api-sig">${entry.sig}</p>
        <p>${entry.summary}</p>
        ${detail}
      </dd>
    </div>`;
}

export const frameworkSnippets: Record<string, { lang: string; code: string }> = {
  vanilla: {
    lang: 'TypeScript',
    code: `import { mountEditor } from '@onwrite/quadro';

const container = document.querySelector<HTMLElement>('#editor')!;

const editor = mountEditor(container, {
  layout: 'panel', // or 'stage'
  onExport({ blob, filename }) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
});

// Load a File, Blob, or HTMLCanvasElement programmatically:
await editor.loadImage(file);

// Clean up when removing the editor:
editor.destroy();`,
  },
  react: {
    lang: 'TSX',
    code: `import { useEffect, useRef } from 'react';
import { mountEditor } from '@onwrite/quadro';
import type { ImageEditor, ImageEditorExport } from '@onwrite/quadro';

type PhotoEditorProps = {
  file?: File;
  onExport: (result: ImageEditorExport) => void | Promise<void>;
};

export function PhotoEditor({ file, onExport }: PhotoEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ImageEditor | null>(null);
  const onExportRef = useRef(onExport);

  // Call the latest onExport without remounting, which would discard the user's edits.
  useEffect(() => {
    onExportRef.current = onExport;
  }, [onExport]);

  useEffect(() => {
    const editor = mountEditor(hostRef.current!, {
      onExport: (result) => onExportRef.current(result),
    });
    editorRef.current = editor;
    return () => {
      editor.destroy();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (file) void editorRef.current?.loadImage(file);
  }, [file]);

  return <div ref={hostRef} style={{ height: 720 }} />;
}`,
  },
  vue: {
    lang: 'Vue SFC',
    code: `<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { mountEditor } from '@onwrite/quadro';
import type { ImageEditor, ImageEditorExport } from '@onwrite/quadro';

// onExport is a prop rather than an emit, so a parent's @export handler can
// return a promise and Done stays busy until its upload settles.
const props = defineProps<{
  file?: File;
  onExport: (result: ImageEditorExport) => void | Promise<void>;
}>();
const host = ref<HTMLElement | null>(null);
let editor: ImageEditor | null = null;

onMounted(() => {
  editor = mountEditor(host.value!, {
    onExport: (result) => props.onExport(result),
  });
  if (props.file) void editor.loadImage(props.file);
});

watch(() => props.file, (file) => {
  if (file) void editor?.loadImage(file);
});

onBeforeUnmount(() => editor?.destroy());
</script>

<template>
  <div ref="host" style="height: 720px" />
</template>`,
  },
  svelte: {
    lang: 'Svelte 5',
    code: `<script lang="ts">
  import { onMount } from 'svelte';
  import { mountEditor } from '@onwrite/quadro';
  import type { ImageEditor, ImageEditorExport } from '@onwrite/quadro';

  let { file, onExport }: {
    file?: File;
    onExport: (result: ImageEditorExport) => void | Promise<void>;
  } = $props();

  let host: HTMLElement;
  let editor = $state.raw<ImageEditor>();

  onMount(() => {
    const instance = mountEditor(host, { onExport: (result) => onExport(result) });
    editor = instance;
    return () => instance.destroy();
  });

  $effect(() => {
    if (file) void editor?.loadImage(file);
  });
</script>

<div bind:this={host} style="height: 720px"></div>`,
  },
};

export function renderFrameworkCode(key: string): { code: string; highlighted: string } {
  const entry = frameworkSnippets[key] ?? frameworkSnippets.vanilla!;
  const trimmed = entry.code.trim();
  return { code: trimmed, highlighted: highlightCode(trimmed) };
}

export const docsHtml = `
<section id="quickstart" class="doc-section">
  <h2>Quick Start</h2>
  <p>
    Install <code>@onwrite/quadro</code>, give the editor a container with an explicit height
    (minimum <code>620px</code>, or <code>360px</code> for a crop-only editor), and call <code>mountEditor</code> with an <code>onExport</code> callback.
    No CSS import or framework adapter is required—Quadro isolates its styles inside Shadow DOM.
  </p>

  ${codeBlock('HTML', `<div id="editor" style="height: 720px"></div>`)}

  ${codeBlock('TypeScript', `import { mountEditor } from '@onwrite/quadro';

const container = document.querySelector<HTMLElement>('#editor');
if (!container) throw new Error('Missing #editor container.');

const editor = mountEditor(container, {
  layout: 'panel', // 'panel' (default) or 'stage'
  async onExport({ blob, filename }) {
    // Upload the PNG Blob, store it, or trigger a browser download.
    const form = new FormData();
    form.append('file', blob, filename);
    await fetch('/api/upload', { method: 'POST', body: form });
  },
});

// Optional: load an initial File, Blob, or HTMLCanvasElement.
// Users can also open, drop, or paste images directly in the editor.
await editor.loadImage(file);`)}

  <div class="callout">
    <strong>Ownership &amp; async exports:</strong> <code>onExport</code> may return a Promise;
    the <strong>Done</strong> button stays busy until it settles and displays any rejection inside
    the editor so the user can retry. For remote images, fetch a <code>Blob</code> under your app's
    CORS rules and pass it to <code>editor.loadImage(blob, name)</code>.
  </div>
</section>

<section id="frameworks" class="doc-section">
  <h2>Framework Integration</h2>
  <p>
    Quadro mounts into any <code>HTMLElement</code>, so React, Vue, Svelte, and plain TypeScript need
    no wrapper library. In a component, mount the editor once, call <code>loadImage</code> when the
    file changes, and call <code>destroy()</code> on unmount. Remounting creates a new, empty editor
    and discards the user's edits.
  </p>

  <div class="code-block" data-framework-tabs>
    <div class="code-head">
      <div class="code-tabs" role="tablist" aria-label="Framework examples">
        <button type="button" role="tab" data-fw="vanilla" aria-selected="true" aria-controls="framework-code">Vanilla TS</button>
        <button type="button" role="tab" data-fw="react" aria-selected="false" aria-controls="framework-code">React</button>
        <button type="button" role="tab" data-fw="vue" aria-selected="false" aria-controls="framework-code">Vue</button>
        <button type="button" role="tab" data-fw="svelte" aria-selected="false" aria-controls="framework-code">Svelte</button>
      </div>
      <button type="button" class="copy-btn" data-fw-copy>Copy</button>
    </div>
    <pre id="framework-code" role="tabpanel" tabindex="0"><code data-fw-code></code></pre>
  </div>
</section>

<section id="dialogs" class="doc-section">
  <h2>Dialogs</h2>
  <p>
    Quadro fits two dialogs: a crop step after an upload, and the full editor over the whole page.
    In both, your app loads the image with <code>loadImage</code>, uploads it from
    <code>onExport</code>, and calls <code>destroy()</code> when the dialog closes.
  </p>

  <h3 id="crop-dialog">Crop after upload</h3>
  <p>
    <code>cropOnly: true</code> shows only Crop: the image in its crop frame, a strip of rotate, flip,
    and aspect-ratio buttons, and a top bar with Revert, Undo/Redo, and Done. It uses one layout at
    every width and needs <code>360px</code> of height. Each image opens on the first of your
    <code>cropPresets</code>, already cropped when its ratio is a number, and <code>labels</code>
    renames Done. <a href="#playground" data-playground-mode="crop">Try it in the playground</a>.
  </p>

  ${codeBlock('TypeScript', `import { mountEditor } from '@onwrite/quadro';
import type { ImageEditorCropPreset, ImageEditorLabels } from '@onwrite/quadro';

const cropPresets: ImageEditorCropPreset[] = [
  { label: 'Original', ratio: 'original' }, // Each image opens on the first preset.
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
editor.destroy();`)}

  <p>
    Give <code>dialogBody</code> a height such as <code>min(70vh, 560px)</code>. The editor does not
    open dropped or pasted files. If the upload rejects, its message shows in the editor and Done
    stays ready to retry.
  </p>

  <h3 id="editor-dialog">Full editor in a dialog</h3>
  <p>
    <code>onClose</code> puts a Close button where Open would be and calls your function when it is
    pressed. Closing the dialog, or asking first, is up to you; the editor does not unmount itself.
    Give the dialog the whole viewport: the editor needs at least <code>620px</code> of height.
  </p>

  ${codeBlock('HTML', `<dialog id="editor-dialog" style="width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0"></dialog>`)}

  ${codeBlock('TypeScript', `import { mountEditor } from '@onwrite/quadro';

const dialog = document.querySelector<HTMLDialogElement>('#editor-dialog')!;
// The editor uses Escape itself, so keep the dialog from closing on it.
dialog.addEventListener('cancel', (event) => event.preventDefault());

async function editImage(file: File) {
  dialog.showModal();
  const editor = mountEditor(dialog, {
    onClose: () => dialog.close(),
    async onExport({ blob, filename }) {
      await upload(blob, filename);
      dialog.close();
    },
  });
  dialog.addEventListener('close', () => editor.destroy(), { once: true });
  await editor.loadImage(file);
}`)}

  <div class="callout">
    <strong>Keep Escape inside the editor.</strong> The editor uses Escape to cancel a drag, stop
    drawing, and leave text editing, so a dialog that closes on Escape throws away the user's edits.
    For a native <code>&lt;dialog&gt;</code>, call <code>preventDefault()</code> in its
    <code>cancel</code> event. For a component library, prevent Escape's default in its callback,
    such as Radix's <code>onEscapeKeyDown</code>. The editor still handles Escape after the page
    prevents its default.
  </div>
</section>

<section id="api" class="doc-section">
  <h2>Editor API (<code>@onwrite/quadro</code>)</h2>
  <p>
    The public surface of <code>@onwrite/quadro</code> stays intentionally small and predictable:
    one mount function, its options, and the handle it returns. An invalid option throws a
    <code>TypeError</code> and mounts nothing. The other exports are types:
    <code>ImageEditor</code>, <code>ImageEditorOptions</code>, <code>ImageEditorExport</code>,
    <code>ImageEditorLayout</code>, <code>ImageEditorCropPreset</code>, and <code>ImageEditorLabels</code>.
  </p>

  <h3>Functions &amp; Handle</h3>
  <dl class="api-list">
    ${apiItem({
      name: 'mountEditor(container, options)',
      sig: '<code>(container: HTMLElement, options: ImageEditorOptions) =&gt; ImageEditor</code>',
      summary: 'Adds one editor to <code>container</code> and returns its handle.',
      detail: 'The editor starts empty until you call <code>loadImage</code> or the user opens, drops, or pastes an image. Other children of <code>container</code> stay where they are.',
    })}
    ${apiItem({
      name: 'editor.loadImage(source, name?)',
      sig: '<code>(source: Blob | HTMLCanvasElement, name?: string) =&gt; Promise&lt;void&gt;</code>',
      summary: 'Opens a <code>File</code>, <code>Blob</code>, or a snapshot of a canvas.',
      detail: 'If calls overlap, only the latest replaces the image. A decode failure rejects and keeps the current image and edits. <code>name</code> sets the export&rsquo;s filename, which otherwise comes from the name of the <code>File</code>.',
    })}
    ${apiItem({
      name: 'editor.destroy()',
      sig: '<code>() =&gt; void</code>',
      summary: 'Removes the editor and frees what it holds.',
      detail: 'Safe to call more than once. It cancels unfinished edits, stops the worker, closes internal bitmaps, and removes only the editor&rsquo;s own element.',
    })}
  </dl>

  <h3>Options</h3>
  <dl class="api-list">
    ${apiItem({
      name: 'onExport',
      required: true,
      sig: '<code>(result: ImageEditorExport) =&gt; void | Promise&lt;void&gt;</code>',
      summary: 'Receives the edited PNG when the user presses <strong>Done</strong>.',
      detail: 'Return a promise to keep Done busy until your upload finishes. If it rejects, the editor shows the error and Done stays ready to retry.',
    })}
    ${apiItem({
      name: 'layout',
      sig: '<code>\'panel\' | \'stage\'</code> · default <code>\'panel\'</code>',
      summary: 'The layout when the editor is at least <code>900px</code> wide.',
      detail: '<code>\'panel\'</code> keeps the tools and their controls in one panel beside the image. <code>\'stage\'</code> puts the tools in a column left of the image and the controls in a strip under it. Narrower editors use a compact layout either way.',
    })}
    ${apiItem({
      name: 'cropPresets',
      sig: '<code>ImageEditorCropPreset[]</code> · default Free, Original, 1:1, 4:3, 16:9',
      summary: 'Crop&rsquo;s aspect-ratio buttons, in order.',
      detail: 'Each is <code>{ label, ratio }</code>, where <code>ratio</code> is <code>\'free\'</code>, <code>\'original\'</code>, or width ÷ height, such as <code>1200 / 630</code>. Each image opens on the first preset, already cropped when its ratio is a number.',
    })}
    ${apiItem({
      name: 'cropOnly',
      sig: '<code>boolean</code> · default <code>false</code>',
      summary: 'Shows only Crop, for a crop step in a dialog.',
      detail: 'Keeps rotate, flip, presets, Revert, Undo/Redo, and Done in one layout at every width, with a <code>360px</code> minimum height. There is no Open button, dropped and pasted files are not opened, and <code>layout</code> has no effect. See <a href="#crop-dialog">Crop after upload</a>.',
    })}
    ${apiItem({
      name: 'labels',
      sig: '<code>Partial&lt;ImageEditorLabels&gt;</code>',
      summary: 'Replaces any of the editor&rsquo;s English strings, by key.',
      detail: 'Covers visible text, accessible names, tooltips, and status messages, such as <code>{ done: \'Crop &amp; upload\' }</code>. Words in braces like <code>{width}</code> are filled in by the editor. Unknown keys throw. The <a href="https://github.com/onwrite/quadro/blob/main/packages/ui/README.md#labels">UI README</a> lists every key.',
    })}
    ${apiItem({
      name: 'onClose',
      sig: '<code>() =&gt; void</code>',
      summary: 'Adds a Close button, for an editor in a dialog.',
      detail: 'The button takes Open&rsquo;s place and calls your function when pressed; closing the dialog is up to you. Dropped and pasted files are not opened. See <a href="#editor-dialog">Full editor in a dialog</a>.',
    })}
  </dl>

  <h3>Export Payload (<code>ImageEditorExport</code>)</h3>
  <dl class="api-list">
    ${apiItem({
      name: 'result.blob',
      sig: '<code>Blob</code>',
      summary: 'The edited image as an 8-bit sRGB PNG at full output resolution.',
      detail: 'The preview&rsquo;s zoom and pan do not affect it.',
    })}
    ${apiItem({
      name: 'result.filename',
      sig: '<code>string</code>',
      summary: 'A suggested name ending in <code>-edited.png</code>.',
      detail: 'It comes from the loaded file&rsquo;s name, or the <code>name</code> passed to <code>loadImage</code>.',
    })}
  </dl>
</section>

<section id="tools" class="doc-section">
  <h2>Built-in Tools &amp; Shortcuts</h2>
  <p>
    Every edit is non-destructive and reversible with bounded undo/redo. There are no per-tool Apply
    or Cancel buttons—edits commit naturally on release, <code>Enter</code>, blur, tool switch, or <strong>Done</strong>.
  </p>

  <div class="table-wrap">
    <table>
      <thead>
        <tr><th>Tool</th><th>Capabilities</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Crop</strong></td>
          <td>Whole-image crop frame applied on release, rule-of-thirds grid while dragging, <strong>Center crop</strong> button, aspect-ratio presets (<code>Free</code>, <code>Original</code>, <code>1:1</code>, <code>4:3</code>, <code>16:9</code>, or your own through <code>cropPresets</code>), quarter-turn rotation, and displayed-axis flips.</td>
        </tr>
        <tr>
          <td><strong>Finetune</strong></td>
          <td>Linear-light <strong>Exposure</strong> (&minus;2 to +2 EV with highlight shoulder), midtone <strong>Brightness</strong>, S-curve <strong>Contrast</strong>, and Oklab perceptual <strong>Saturation</strong> with per-slider undoable resets.</td>
        </tr>
        <tr>
          <td><strong>Filters</strong></td>
          <td>Eight built-in color recipes (<code>Vivid</code>, <code>Warm</code>, <code>Cool</code>, <code>Fade</code>, <code>Film</code>, <code>Mono</code>, <code>Noir</code>, <code>Dramatic</code>) with adjustable 0–100% strength and live thumbnails, applied before Finetune.</td>
        </tr>
        <tr>
          <td><strong>Background</strong></td>
          <td>Eight built-in backgrounds (<code>Cobalt</code>, <code>Aurora</code>, <code>Violet</code>, <code>Sunset</code>, <code>Peach</code>, <code>Mint</code>, <code>Graphite</code>, <code>Paper</code>) behind the image, with sliders for padding, rounded corners, and shadow.</td>
        </tr>
        <tr>
          <td><strong>Annotate</strong></td>
          <td>Defaults to <strong>Marker</strong> freehand drawing (with a live circular brush cursor), plus <strong>Rectangle</strong>, <strong>Line</strong>, and direct on-image <strong>Text</strong>. Includes a circular <strong>Line color</strong> ring, compact <strong>Line width</strong> selector, HSV/hex/opacity/palette picker, selection, dragging, and floating delete.</td>
        </tr>
        <tr>
          <td><strong>Resize</strong></td>
          <td>Inline width &times; height fields with aspect-ratio lock, debounced auto-apply with smooth preview transitions, live scale badge, full-bleed dimmed overflow preview, and top-bar <strong>Natural size</strong> reset.</td>
        </tr>
      </tbody>
    </table>
  </div>

  <h3>Navigation &amp; Keyboard Shortcuts</h3>
  <ul>
    <li><kbd>Space</kbd> + drag, middle-mouse drag, or wheel pans a zoomed image; <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + wheel zooms.</li>
    <li>Hold the top-bar <strong>Compare</strong> eye button to preview the unedited original at any time.</li>
    <li><kbd>Esc</kbd> cancels an active drag, closes popovers, exits drawing mode, or discards an invalid field draft.</li>
    <li>With the crop frame focused: arrow keys move it, <kbd>Shift</kbd> + arrow keys resize it, and <kbd>Esc</kbd> restores it; holding keys applies one crop when they are released.</li>
    <li>With the canvas focused: <kbd>&larr;</kbd> / <kbd>&rarr;</kbd> cycle annotations, <kbd>Home</kbd> / <kbd>End</kbd> jump to first/last, <kbd>Enter</kbd> opens text editing or centers a crop, and <kbd>Delete</kbd> / <kbd>Backspace</kbd> removes the selected object.</li>
  </ul>
</section>

<section id="packages" class="doc-section">
  <h2>Core &amp; Browser SDKs</h2>
  <p>
    Building a completely custom interface? Install the lower-level packages directly. All three
    packages share the exact same transform math, serializable document model, and rendering pipeline.
  </p>

  <h3><code>@onwrite/quadro-core</code> — Zero-Dependency Document Model</h3>
  <p>
    Pure TypeScript with no DOM, Canvas, or framework imports. Models three explicit coordinate
    spaces—<strong>Source</strong> (original pixels), <strong>Output</strong> (post-geometry pixels),
    and <strong>Viewport</strong> (display/interaction, kept outside document state). Every snapshot is
    serializable with <code>JSON.stringify</code> and deeply frozen at runtime.
  </p>

  ${codeBlock('TypeScript', `import {
  addAnnotation,
  createImageDocument,
  createImageHistory,
  identityMatrix,
  updateImageFilter,
  updateImageGeometry,
} from '@onwrite/quadro-core';

const doc = createImageDocument({ id: 'photo-1', width: 2000, height: 1304 });
const history = createImageHistory(doc);

history.commit(updateImageGeometry(history.document, {
  crop: { x: 100, y: 80, width: 1600, height: 1000 },
  rotation: Math.PI / 2,
}));

history.commit(updateImageFilter(history.document, { name: 'film', strength: 0.85 }));

history.commit(addAnnotation(history.document, {
  type: 'path',
  id: 'stroke-1',
  points: [{ x: 120, y: 200 }, { x: 260, y: 240 }, { x: 380, y: 180 }],
  transform: identityMatrix(),
  opacity: 1,
  stroke: { color: { r: 147, g: 120, b: 255, a: 1 }, width: 16 },
}));

const serialized = JSON.stringify(history.document);`)}

  <div class="table-wrap">
    <table>
      <thead>
        <tr><th>Package</th><th>Key Exports</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><code>@onwrite/quadro-core</code></td>
          <td><code>createImageDocument</code>, <code>updateImageGeometry</code>, <code>updateImageAdjustments</code>, <code>updateImageFilter</code>, <code>updateImageBackground</code>, <code>imageFilterNames</code>, <code>imageBackgroundNames</code>, <code>planImageTransform</code>, <code>addAnnotation</code>, <code>updateAnnotation</code>, <code>removeAnnotation</code>, <code>reorderAnnotation</code>, <code>createImageHistory</code>, matrix &amp; coordinate helpers, and types (<code>ImageDocument</code>, <code>PathAnnotation</code>, <code>RectangleAnnotation</code>, <code>LineAnnotation</code>, <code>TextAnnotation</code>).</td>
        </tr>
        <tr>
          <td><code>@onwrite/quadro-browser</code></td>
          <td><code>createEditorController</code> (state, history, transactions, background worker, filter thumbnails, PNG export), <code>createCanvasRenderer</code> (direct Canvas 2D render &amp; PNG export), <code>hitTestAnnotation</code>, <code>bindAnnotationPointerEvents</code>, <code>measureAnnotationText</code>, <code>renderBackgroundThumbnail</code>.</td>
        </tr>
      </tbody>
    </table>
  </div>

  <h3><code>@onwrite/quadro-browser</code> — Headless Controller &amp; Renderer</h3>
  ${codeBlock('TypeScript', `import { createImageDocument } from '@onwrite/quadro-core';
import { createEditorController, bindAnnotationPointerEvents } from '@onwrite/quadro-browser';

const bitmap = await createImageBitmap(file);
const doc = createImageDocument({ id: 'photo-1', width: bitmap.width, height: bitmap.height });
const editor = createEditorController(doc, bitmap);

editor.setPreview(canvas);
const pointers = bindAnnotationPointerEvents(canvas, editor, { tolerance: 4 });

editor.updateAdjustments({ exposure: 0.4, contrast: 1.15 });
const pngBlob = await editor.exportPng();

pointers.dispose();
editor.dispose();
bitmap.close(); // Caller owns the original ImageBitmap at the browser layer.`)}
</section>

<section id="requirements" class="doc-section">
  <h2>Bundlers, CSP &amp; Browser Requirements</h2>
  <p>
    Quadro ships clean ES modules with TypeScript declarations (validated under both
    <code>NodeNext</code> and <code>Bundler</code> resolution) and bundles no polyfills.
  </p>

  <ul>
    <li><strong>Module workers:</strong> <code>@onwrite/quadro-browser</code> spawns its color-processing worker via <code>new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' })</code>. Vite bundles and emits this asset automatically; if a worker cannot initialize, Quadro falls back to synchronous Canvas 2D/CPU rendering without failing.</li>
    <li><strong>WebGL2 acceleration:</strong> Used automatically for large interactive adjustment previews with an automatic per-frame CPU fallback on unavailable or lost GPU contexts.</li>
    <li><strong>Secure context &amp; APIs:</strong> Requires HTTPS or <code>localhost</code> (for <code>crypto.randomUUID</code>), Canvas 2D, <code>createImageBitmap</code>, Shadow DOM, <code>ResizeObserver</code>, Pointer Events, CSS container queries, and the native Popover API.</li>
    <li><strong>CSP considerations:</strong> Permit the emitted worker script under <code>worker-src</code> to enable background processing. The UI injects a native <code>&lt;style&gt;</code> element inside its Shadow DOM; strict inline-style CSP environments should validate host policy (there is no style nonce API yet).</li>
    <li><strong>Limits:</strong> Exports a single 8-bit sRGB PNG with transparency; EXIF metadata, animation, and color profiles are not preserved. Text annotations are single-line built-in sans-serif. The largest image you can open depends on the browser's decoder and canvas memory limits.</li>
    <li><strong>Tested browsers:</strong> Automated tests run in the desktop Chromium, Firefox, and WebKit builds pinned by Playwright, and against the packed npm archives in a clean install. They do not set a minimum browser version or cover real mobile devices.</li>
  </ul>
</section>
`;
