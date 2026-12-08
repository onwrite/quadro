import { identityMatrix } from '@onwrite/quadro-core';
import type { AffineMatrix, Point } from '@onwrite/quadro-core';
import type { EditorController } from './controller.js';

/** Marks a key one of the editor's handlers acted on; shared with @onwrite/quadro by its registry name. */
const handledKey = Symbol.for('@onwrite/quadro.handledKey');

export interface AnnotationPointerOptions {
  /** Returns the current preview transform. Read at pointer events; defaults to identity. */
  readonly getOutputToCanvas?: () => AffineMatrix;
  /** Picking distance in canvas bitmap pixels, as in hitTestAnnotation. Defaults to zero. */
  readonly tolerance?: number;
  readonly onError?: (error: unknown) => void;
}

export interface AnnotationPointerBinding {
  /** Cancels only this binding's current gesture. Safe when idle. */
  readonly cancel: () => void;
  /** Cancels its gesture, removes listeners, and restores owned styles. Idempotent. */
  readonly dispose: () => void;
}

interface CanvasMetrics {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
}

function reportUnhandled(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else globalThis.setTimeout(() => { throw error; }, 0);
}

/** Binds one primary pointer to the controller's selection/move commands. */
export function bindAnnotationPointerEvents(
  canvas: HTMLCanvasElement,
  editor: EditorController,
  options: AnnotationPointerOptions = {},
): AnnotationPointerBinding {
  const { getOutputToCanvas, onError } = options;
  const tolerance = options.tolerance ?? 0;
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Pointer tolerance must be non-negative and finite.');
  if (getOutputToCanvas !== undefined && typeof getOutputToCanvas !== 'function') throw new TypeError('Viewport getter must be a function.');
  if (onError !== undefined && typeof onError !== 'function') throw new TypeError('Error handler must be a function.');
  const document = canvas.ownerDocument;
  const window = document.defaultView;
  if (window === null) throw new Error('Pointer bindings require a browser window.');
  let disposed = false;
  let active: { pointerId: number; metrics: CanvasMetrics; viewport: AffineMatrix } | null = null;

  function report(error: unknown): void {
    if (onError === undefined) reportUnhandled(error);
    else {
      try { onError(error); }
      catch (handlerError) { reportUnhandled(handlerError); }
    }
  }

  function metrics(): CanvasMetrics {
    if (!canvas.isConnected) throw new Error('Pointer canvas must be connected.');
    // Bounding rectangles cannot recover rotation, skew, or reflection. Those
    // belong in outputToCanvas; positive axis-aligned CSS scaling is supported.
    for (let element: Element | null = canvas; element !== null;) {
      const style = window!.getComputedStyle(element);
      const transform = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
      const scale = style.scale === 'none' ? [1, 1] : style.scale.split(/\s+/).map(Number);
      if (!transform.is2D || transform.b !== 0 || transform.c !== 0 || transform.a <= 0 || transform.d <= 0 ||
        !scale.every(Number.isFinite) || scale[0]! <= 0 || (scale[1] ?? scale[0]!) <= 0 ||
        style.rotate !== 'none' || style.perspective !== 'none') {
        throw new RangeError('Pointer canvas ancestors require positive axis-aligned CSS transforms without rotation or perspective.');
      }
      const root = element.getRootNode();
      element = element.assignedSlot ?? element.parentElement ?? (root instanceof window!.ShadowRoot ? root.host : null);
    }
    const style = window!.getComputedStyle(canvas);
    if (style.objectFit !== 'fill') throw new RangeError('Pointer canvas requires object-fit: fill.');
    const insetX = parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const insetY = parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
    const extraWidth = insetX + parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight);
    const extraHeight = insetY + parseFloat(style.borderBottomWidth) + parseFloat(style.paddingBottom);
    const contentWidth = parseFloat(style.width) - (style.boxSizing === 'border-box' ? extraWidth : 0);
    const contentHeight = parseFloat(style.height) - (style.boxSizing === 'border-box' ? extraHeight : 0);
    const bounds = canvas.getBoundingClientRect();
    const scaleX = bounds.width / (contentWidth + extraWidth);
    const scaleY = bounds.height / (contentHeight + extraHeight);
    const result = {
      left: bounds.left + insetX * scaleX, top: bounds.top + insetY * scaleY,
      width: contentWidth * scaleX, height: contentHeight * scaleY,
      bitmapWidth: canvas.width, bitmapHeight: canvas.height,
    };
    if (!Object.values(result).every(Number.isFinite) || result.width <= 0 || result.height <= 0 ||
      result.bitmapWidth <= 0 || result.bitmapHeight <= 0) throw new RangeError('Pointer canvas must have positive finite content dimensions.');
    return result;
  }

  function viewport(): AffineMatrix {
    const { a, b, c, d, e, f } = getOutputToCanvas?.() ?? identityMatrix();
    return { a, b, c, d, e, f };
  }

  function point(event: PointerEvent, box: CanvasMetrics): Point {
    return {
      x: (event.clientX - box.left) * box.bitmapWidth / box.width,
      y: (event.clientY - box.top) * box.bitmapHeight / box.height,
    };
  }

  function release(pointerId: number): void {
    try { if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId); }
    catch (error) { report(error); }
  }

  function finish(commit: boolean): void {
    const session = active;
    if (session === null) return;
    active = null;
    try {
      if (editor.state.isDraggingAnnotation) {
        if (commit) editor.commitTransaction();
        else editor.cancelTransaction();
      }
    } finally {
      release(session.pointerId);
    }
  }

  function cancel(): void {
    try { finish(false); }
    catch (error) { report(error); }
  }

  const unsubscribe = editor.subscribe((state) => {
    // Observe ordered snapshots, including a subscriber ending a gesture while
    // begin/update is still publishing. Never adopt a later foreign transaction.
    if (active !== null && !state.isDraggingAnnotation) {
      const pointerId = active.pointerId;
      active = null;
      release(pointerId);
    }
  });

  function down(event: PointerEvent): void {
    if (disposed || active !== null || event.defaultPrevented || !event.isPrimary || event.button !== 0 || editor.state.isTransactionActive) return;
    try {
      const box = metrics();
      const origin = point(event, box);
      if (origin.x < 0 || origin.y < 0 || origin.x > box.bitmapWidth || origin.y > box.bitmapHeight) return;
      const session = { pointerId: event.pointerId, metrics: box, viewport: viewport() };
      if (disposed || editor.state.isTransactionActive) return;
      active = session;
      editor.beginAnnotationDrag(origin, { outputToCanvas: session.viewport, tolerance });
      if (active !== session || !editor.state.isDraggingAnnotation) {
        if (active === session) active = null;
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    } catch (error) {
      cancel();
      report(error);
    }
  }

  function move(event: PointerEvent, commit: boolean): void {
    const session = active;
    if (disposed || session === null || event.pointerId !== session.pointerId) return;
    try {
      if (!editor.state.isDraggingAnnotation || (!commit && (event.buttons & 1) === 0)) {
        cancel();
        return;
      }
      const box = metrics();
      const transform = viewport();
      if (Object.keys(box).some((key) => box[key as keyof CanvasMetrics] !== session.metrics[key as keyof CanvasMetrics]) ||
        Object.keys(transform).some((key) => transform[key as keyof AffineMatrix] !== session.viewport[key as keyof AffineMatrix])) {
        cancel();
        return;
      }
      if (active !== session) return;
      editor.updateAnnotationDrag(point(event, box));
      event.preventDefault();
      if (commit && active === session) finish(true);
    } catch (error) {
      cancel();
      report(error);
    }
  }

  function onMove(event: PointerEvent): void { move(event, false); }
  function up(event: PointerEvent): void { move(event, true); }
  function aborted(event: PointerEvent): void { if (event.pointerId === active?.pointerId) cancel(); }
  function lostCapture(event: PointerEvent): void {
    if (event.target === document && !canvas.hasPointerCapture(event.pointerId)) aborted(event);
  }
  function keydown(event: KeyboardEvent): void {
    // Escape cancels even when the page prevented its default first, as dialog libraries do to stay open.
    // It skips only an Escape that @onwrite/quadro's own handlers acted on, which carries this mark.
    if (event.key === 'Escape' && active !== null && !(handledKey in event)) {
      event.preventDefault();
      Object.defineProperty(event, handledKey, { value: true });
      cancel();
    }
  }
  function blur(): void { cancel(); }

  const touchAction = canvas.style.getPropertyValue('touch-action');
  const touchPriority = canvas.style.getPropertyPriority('touch-action');
  canvas.style.setProperty('touch-action', 'none', 'important');
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', aborted);
  canvas.addEventListener('lostpointercapture', aborted);
  document.addEventListener('lostpointercapture', lostCapture, true);
  document.addEventListener('keydown', keydown);
  window.addEventListener('blur', blur);

  return Object.freeze({
    cancel,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', aborted);
      canvas.removeEventListener('lostpointercapture', aborted);
      document.removeEventListener('lostpointercapture', lostCapture, true);
      document.removeEventListener('keydown', keydown);
      window.removeEventListener('blur', blur);
      unsubscribe();
      cancel();
      if (canvas.style.getPropertyValue('touch-action') === 'none' && canvas.style.getPropertyPriority('touch-action') === 'important') {
        if (touchAction === '') canvas.style.removeProperty('touch-action');
        else canvas.style.setProperty('touch-action', touchAction, touchPriority);
      }
    },
  });
}
