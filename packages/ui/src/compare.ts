import { createImageDocument } from '@onwrite/quadro-core';
import { createCanvasRenderer } from '@onwrite/quadro-browser';
import type { EditorContext } from './context.js';
import type { createCropOverlay } from './crop.js';
import { findElement } from './elements.js';
import type { Viewport } from './viewport.js';

/** Press-and-hold Compare: shows the original (pointer or keyboard) without touching document history. */
export function bindCompare(context: EditorContext, crop: ReturnType<typeof createCropOverlay>, viewport: Viewport,
  hasImageEdits: () => boolean) {
  const { root, elements, listen, report, sync } = context;
  const { canvas, overflowCanvas, selection, cropOverlay, cropCenter, resizeBadge, remove } = elements;
  const button = findElement<HTMLButtonElement>(root, '[data-compare]');
  const badge = findElement(root, '[data-compare-badge]');
  let comparing = false;
  let pointerId: number | null = null;

  function render(): void {
    const active = context.session;
    if (!active || context.disposed || !comparing || canvas.width <= 0 || canvas.height <= 0) return;
    const document = active.editor.state.document;
    const original = createImageDocument(document.source);
    const { width, height } = viewport.bounds;
    const unchangedGeometry = document.background === null && document.geometry.rotation === 0 && !document.geometry.flipX && !document.geometry.flipY &&
      document.geometry.outputSize === null && document.geometry.crop.x === 0 && document.geometry.crop.y === 0 &&
      document.geometry.crop.width === document.source.width && document.geometry.crop.height === document.source.height;
    let compareViewport = viewport.matrix;
    if (!unchangedGeometry && width > 0 && height > 0) {
      const fit = Math.min(Math.max(1, width - 16) / original.source.width, Math.max(1, height - 16) / original.source.height, 1);
      const scaleX = fit * canvas.width / width;
      const scaleY = fit * canvas.height / height;
      compareViewport = {
        a: scaleX, b: 0, c: 0, d: scaleY,
        e: canvas.width / 2 - original.source.width / 2 * scaleX,
        f: canvas.height / 2 - original.source.height / 2 * scaleY,
      };
    }
    try {
      active.compareRenderer ??= createCanvasRenderer(original.source.id, active.bitmap);
      active.compareRenderer.render(canvas, original, { outputToCanvas: compareViewport });
    } catch (error) { report(error); }
  }

  function start(): void {
    const active = context.session;
    if (!active || context.disposed || comparing || !hasImageEdits()) return;
    comparing = true;
    active.editor.setPreview(null);
    button.setAttribute('data-comparing', '');
    badge.hidden = false;
    resizeBadge.hidden = true;
    cropOverlay.setAttribute('hidden', '');
    overflowCanvas.hidden = true;
    cropCenter.hidden = true;
    selection.setAttribute('hidden', '');
    remove.hidden = true;
    render();
  }

  function end(): void {
    if (!comparing) return;
    comparing = false;
    pointerId = null;
    button.removeAttribute('data-comparing');
    badge.hidden = true;
    cropOverlay.toggleAttribute('hidden', crop.rect === null);
    const active = context.session;
    if (active && !context.disposed) {
      active.editor.setPreview(canvas, { outputToCanvas: viewport.matrix, uncropped: crop.rect !== null });
      viewport.renderOverflow();
      sync();
    }
  }

  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || button.disabled) return;
    pointerId = event.pointerId;
    button.setPointerCapture(event.pointerId);
    start();
  }, listen);
  const stopPointer = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) return;
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    end();
  };
  button.addEventListener('pointerup', stopPointer, listen);
  button.addEventListener('pointercancel', stopPointer, listen);
  button.addEventListener('lostpointercapture', stopPointer, listen);
  button.addEventListener('keydown', event => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat && !button.disabled) {
      event.preventDefault();
      start();
    }
  }, listen);
  button.addEventListener('keyup', event => {
    if (event.key === ' ' || event.key === 'Enter') end();
  }, listen);
  button.addEventListener('blur', end, listen);

  return {
    get active(): boolean { return comparing; },
    render,
    end,
    sync(enabled: boolean): void {
      button.disabled = !enabled;
      if (!enabled && comparing) end();
    },
  };
}
