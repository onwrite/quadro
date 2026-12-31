import type { EditorContext } from './context.js';
import { findElement, isEditableTarget } from './elements.js';

/** Opens images from the file picker, and from dropped or pasted files where the editor accepts them. */
export function bindOpenFiles(context: EditorContext, opensFiles: boolean, open: (file: File) => Promise<void>): void {
  const { root, elements: { workbench }, listen } = context;
  const file = findElement<HTMLInputElement>(root, '[data-file]');
  const dropOverlay = findElement(root, '[data-drop-overlay]');
  let dragDepth = 0;

  // Native file errors are shown in the editor; API callers receive the rejection.
  function openNative(chosen: File): void {
    void open(chosen).catch(() => {});
  }

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = ''; // Selecting the same file again should reopen it.
    if (chosen) openNative(chosen);
  }, listen);
  // Drag-and-drop image files onto the editor.
  workbench.addEventListener('dragenter', event => {
    if (!opensFiles || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    dragDepth++;
    dropOverlay.hidden = false;
  }, listen);
  workbench.addEventListener('dragover', event => {
    if (!opensFiles || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, listen);
  workbench.addEventListener('dragleave', () => {
    if (dragDepth <= 0) return;
    if (--dragDepth === 0) dropOverlay.hidden = true;
  }, listen);
  workbench.addEventListener('drop', event => {
    if (!opensFiles) return;
    dragDepth = 0;
    dropOverlay.hidden = true;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    event.preventDefault();
    const imageFile = Array.from(files).find(item => item.type.startsWith('image/')) ?? files[0];
    if (imageFile) openNative(imageFile);
  }, listen);
  // Paste an image from the clipboard when not editing a text or number field.
  const onPaste = (event: ClipboardEvent): void => {
    if (context.disposed || !opensFiles || isEditableTarget(event.composedPath()[0] ?? null)) return;
    const items = event.clipboardData?.files;
    if (!items?.length) return;
    const imageFile = Array.from(items).find(item => item.type.startsWith('image/'));
    if (!imageFile) return;
    event.preventDefault();
    openNative(imageFile);
  };
  root.addEventListener('paste', event => onPaste(event as ClipboardEvent), listen);
  root.host.addEventListener('paste', event => onPaste(event as ClipboardEvent), listen);
}
