import { multiplyMatrices, planImageTransform, transformPoint } from '@onwrite/quadro-core';
import type { AffineMatrix } from '@onwrite/quadro-core';
import { hitTestAnnotation, measureAnnotationText } from '@onwrite/quadro-browser';
import type { EditorController } from '@onwrite/quadro-browser';
import type { bindAnnotationControls } from './annotation-controls.js';
import { handleKey, keyHandled } from './keys.js';

/** Native caret and selection over Canvas paint, sharing the text control's history. */
export function bindInlineText(
  layer: HTMLElement,
  canvas: HTMLCanvasElement,
  editor: EditorController,
  getViewport: () => AffineMatrix,
  controls: ReturnType<typeof bindAnnotationControls>,
  onError: (error: unknown) => void,
) {
  const input = layer.querySelector<HTMLInputElement>('input')!;
  const events = new AbortController();
  let editingId: string | null = null;
  let publishing = false;

  function finish(commit: boolean): void {
    if (editingId === null) return;
    editingId = null;
    layer.hidden = true;
    controls.finish(commit);
    input.blur();
  }

  function safely(action: () => void): void {
    try { action(); } catch (error) { onError(error); }
  }

  function sync(): void {
    if (editingId === null || publishing) return;
    const state = editor.state;
    const node = state.document.annotations.find(annotation => annotation.id === editingId);
    if (node?.type !== 'text' || state.selectedAnnotationId !== editingId) {
      finish(true);
      return;
    }
    if (input.value !== node.text) input.value = node.text;
    const style = getComputedStyle(layer);
    const width = parseFloat(style.width), height = parseFloat(style.height);
    if (!(width > 0 && height > 0)) return;
    // Bitmap pixels become local CSS pixels; host CSS scaling remains the browser's job.
    const css = { a: width / canvas.width, b: 0, c: 0, d: height / canvas.height, e: 0, f: 0 };
    const viewport = multiplyMatrices(css, getViewport());
    const matrix = multiplyMatrices(viewport, node.transform);
    const origin = transformPoint(node.position, matrix);
    input.style.transform = `matrix(${matrix.a},${matrix.b},${matrix.c},${matrix.d},${origin.x},${origin.y})`;
    input.style.fontSize = `${node.fontSize}px`;
    input.style.width = `${Math.max(node.fontSize, measureAnnotationText(node.text, node.fontSize).width + node.fontSize * .25)}px`;
    input.style.height = `${node.fontSize}px`;
    input.style.lineHeight = `${node.fontSize}px`;
    // Match the renderer's crop footprint, including rotated and flipped images.
    const plan = planImageTransform(state.document);
    const crop = plan.sourceRect;
    const mapping = multiplyMatrices(viewport, plan.sourceToOutput);
    const corners = [
      { x: crop.x, y: crop.y }, { x: crop.x + crop.width, y: crop.y },
      { x: crop.x + crop.width, y: crop.y + crop.height }, { x: crop.x, y: crop.y + crop.height },
    ].map(point => { const mapped = transformPoint(point, mapping); return `${mapped.x}px ${mapped.y}px`; });
    layer.style.clipPath = `polygon(${corners.join(',')})`;
    input.scrollLeft = 0;
  }

  function start(): void {
    finish(true);
    controls.finish(true);
    const state = editor.state;
    const node = state.document.annotations.find(annotation => annotation.id === state.selectedAnnotationId);
    if (node?.type !== 'text' || state.isTransactionActive) return;
    editingId = node.id;
    input.value = node.text;
    layer.hidden = false;
    sync();
    input.focus({ preventScroll: true });
    input.select();
  }

  const listen = { signal: events.signal };
  input.addEventListener('input', () => {
    if (editingId === null) return;
    // beginTransaction publishes the old text before the draft. Keep the native
    // caret and composition intact through both synchronous notifications.
    publishing = true;
    try { safely(() => controls.setText(input.value)); }
    finally { publishing = false; sync(); }
  }, listen);
  input.addEventListener('blur', () => safely(() => finish(true)), listen);
  input.addEventListener('keydown', event => {
    if (event.isComposing || keyHandled(event) || !['Enter', 'Escape'].includes(event.key)) return;
    handleKey(event);
    safely(() => finish(event.key === 'Enter'));
    canvas.focus({ preventScroll: true });
  }, listen);
  // Drawing tools receive input on the SVG above Canvas. Listen on their shared
  // stage, while leaving native word selection and the crop surface alone.
  canvas.parentElement!.addEventListener('dblclick', event => safely(() => {
    if (!(event.target instanceof Element) || !event.target.closest('[data-preview], [data-selection]')) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height || editor.state.isTransactionActive) return;
    const id = hitTestAnnotation(editor.state.document, {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    }, { outputToCanvas: getViewport(), tolerance: 6 });
    if (editor.state.document.annotations.find(node => node.id === id)?.type !== 'text') return;
    editor.selectAnnotation(id);
    start();
  }), listen);
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      safely(start);
    }
  }, listen);
  const unsubscribe = editor.subscribe(sync);
  return {
    start,
    sync,
    finish,
    dispose(): void {
      events.abort();
      unsubscribe();
      finish(false);
    },
  };
}
