import { identityMatrix, planImageTransform } from '@onwrite/quadro-core';
import type { AffineMatrix, Rect, Size } from '@onwrite/quadro-core';
import { createCanvasRenderer } from '@onwrite/quadro-browser';
import type { EditorContext } from './context.js';
import { uncroppedDocument } from './crop.js';
import type { createCropOverlay } from './crop.js';
import { findElement, isEditableTarget } from './elements.js';
import { naturalOutputSize } from './output-size.js';

export interface ViewportHooks {
  /** Compare draws the original in place of the preview while it is held. */
  readonly isComparing: () => boolean;
  readonly renderCompare: () => void;
  /** Shows the output's dimensions and returns them. */
  readonly showOutputSize: () => Size;
  /** The stage's size or density changed, just before the view follows it. */
  readonly onResize: () => void;
  /** The view moved by one frame of a refit. */
  readonly onMove: () => void;
  readonly onRefresh: () => void;
}

export type Viewport = ReturnType<typeof bindViewport>;

// Critically damped spring normalized to [0, 1]: zero velocity at rest and settle, with a
// gentle start and long, weightless deceleration that feels natural to the human eye.
const springOmega = 7.2;
const springNorm = 1 - (1 + springOmega) * Math.exp(-springOmega);
function springEase(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const s = t * springOmega;
  return (1 - (1 + s) * Math.exp(-s)) / springNorm;
}

/** Where the image sits on the stage: fit, zoom, pan, smooth refits, and the crop view's centering. */
export function bindViewport(context: EditorContext, crop: ReturnType<typeof createCropOverlay>, hooks: ViewportHooks) {
  const { root, elements, t, listen, cropOnly, status, report } = context;
  const { workbench, stage, canvas, overflowCanvas, cropOverlay, cropCenter } = elements;
  const zoom = findElement<HTMLSelectElement>(root, '[data-zoom]');
  const zoomButtons = root.querySelectorAll<HTMLButtonElement>('[data-zoom-step]');
  const zoomLevels = Array.from(zoom.options).slice(1).map(option => Number(option.value));
  let matrix: AffineMatrix = identityMatrix();
  let previewScale = 1;
  let previewBounds = { width: 0, height: 0, density: 0 };
  let pan = { x: 0, y: 0 };
  let panLimits = { x: 0, y: 0 };
  let spaceHeld = false;
  let panGesture: { pointerId: number; startX: number; startY: number; startPanX: number; startPanY: number } | null = null;
  let wheelZoomAccum = 0;
  let overflowFrame: number | null = null;
  // A refit after a crop or resize moves the view smoothly; any new input or layout change ends it at once.
  let motion: number | null = null;
  // The frame the crop view is centered on. Applying a crop leaves it, so the view stays put
  // until the user centers it; entering Crop or changing orientation centers it.
  let cropFocus: Rect | null = null;

  function stopMotion(): void {
    if (motion !== null) cancelAnimationFrame(motion);
    motion = null;
  }

  function syncZoomButtons(): void {
    for (const button of zoomButtons) {
      const atLimit = button.dataset.zoomStep === '1'
        ? previewScale >= zoomLevels.at(-1)!
        : previewScale <= zoomLevels[0]!;
      button.disabled = context.session === null || atLimit;
    }
  }

  // Moves to the next listed zoom level in or out, if there is one.
  function stepZoom(stepIn: boolean): void {
    const next = stepIn
      ? zoomLevels.find(value => value > previewScale + 1e-6)
      : [...zoomLevels].reverse().find(value => value < previewScale - 1e-6);
    if (next === undefined) return;
    zoom.value = String(next);
    refresh();
  }

  function scheduleOverflow(): void {
    if (context.disposed || overflowFrame !== null) return;
    overflowFrame = requestAnimationFrame(() => {
      overflowFrame = null;
      renderOverflow();
    });
  }

  function cancelOverflow(): void {
    if (overflowFrame !== null) cancelAnimationFrame(overflowFrame);
    overflowFrame = null;
  }

  // Renders the portion of the image that extends past the stage behind the translucent editor chrome.
  function renderOverflow(imageSmoothingQuality?: ImageSmoothingQuality): void {
    const active = context.session;
    if (context.disposed || !active || hooks.isComparing() || canvas.width <= 0 || canvas.height <= 0) {
      overflowCanvas.hidden = true;
      return;
    }
    const document = active.editor.state.document;
    const shown = crop.rect !== null ? uncroppedDocument(document) : document;
    const output = planImageTransform(shown).outputSize;
    const imgLeft = matrix.e;
    const imgTop = matrix.f;
    const imgRight = matrix.e + matrix.a * output.width;
    const imgBottom = matrix.f + matrix.d * output.height;
    const overflows = imgLeft < -0.5 || imgTop < -0.5 || imgRight > canvas.width + 0.5 || imgBottom > canvas.height + 0.5;
    if (!overflows) {
      overflowCanvas.hidden = true;
      return;
    }
    const wbBox = workbench.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    if (wbBox.width <= 0 || wbBox.height <= 0 || stageBox.width <= 0 || stageBox.height <= 0) {
      overflowCanvas.hidden = true;
      return;
    }
    const density = window.devicePixelRatio || 1;
    const bw = Math.max(1, Math.round(wbBox.width * density));
    const bh = Math.max(1, Math.round(wbBox.height * density));
    if (overflowCanvas.width !== bw) overflowCanvas.width = bw;
    if (overflowCanvas.height !== bh) overflowCanvas.height = bh;
    overflowCanvas.hidden = false;
    const scaleX = (stageBox.width / canvas.width) * (bw / wbBox.width);
    const scaleY = (stageBox.height / canvas.height) * (bh / wbBox.height);
    const stageX = (stageBox.left - wbBox.left) * bw / wbBox.width;
    const stageY = (stageBox.top - wbBox.top) * bh / wbBox.height;
    const overflowViewport: AffineMatrix = {
      a: matrix.a * scaleX,
      b: 0,
      c: 0,
      d: matrix.d * scaleY,
      e: stageX + matrix.e * scaleX,
      f: stageY + matrix.f * scaleY,
    };
    try {
      active.overflowRenderer ??= createCanvasRenderer(document.source.id, active.bitmap);
      active.overflowRenderer.render(overflowCanvas, shown, {
        outputToCanvas: overflowViewport,
        ...(imageSmoothingQuality === undefined ? {} : { imageSmoothingQuality }),
      });
      // Clear strictly inside the stage so transparent PNGs never double-blend and edges never leave a 1px seam.
      const clearX = Math.ceil(stageX);
      const clearY = Math.ceil(stageY);
      const clearW = Math.floor(stageX + stageBox.width * bw / wbBox.width) - clearX;
      const clearH = Math.floor(stageY + stageBox.height * bh / wbBox.height) - clearY;
      if (clearW > 0 && clearH > 0) overflowCanvas.getContext('2d')?.clearRect(clearX, clearY, clearW, clearH);
    } catch (error) { report(error); }
  }

  function show(next: AffineMatrix, imageSmoothingQuality?: ImageSmoothingQuality): void {
    matrix = next;
    if (hooks.isComparing()) hooks.renderCompare();
    else context.session?.editor.setPreview(canvas, {
      outputToCanvas: next,
      uncropped: crop.rect !== null,
      ...(imageSmoothingQuality === undefined ? {} : { imageSmoothingQuality }),
    });
    crop.update(next, canvas);
    if (hooks.isComparing()) cropOverlay.setAttribute('hidden', '');
    renderOverflow(imageSmoothingQuality);
    placeCropCenter();
  }

  function cropOffCenter(): boolean {
    const frame = crop.initial;
    return !!frame && !!cropFocus && (frame.x !== cropFocus.x || frame.y !== cropFocus.y ||
      frame.width !== cropFocus.width || frame.height !== cropFocus.height);
  }

  // The button sits at the center of the applied frame, hidden while it is dragged or moving.
  function placeCropCenter(): void {
    const frame = crop.rect;
    const visible = !!frame && !hooks.isComparing() && cropOffCenter() && motion === null && !cropOverlay.hasAttribute('data-dragging');
    cropCenter.hidden = !visible;
    if (!visible || !frame) return;
    const box = canvas.getBoundingClientRect();
    if (box.width <= 0 || canvas.width <= 0) return;
    const x = (matrix.a * (frame.x + frame.width / 2) + matrix.e) * box.width / canvas.width;
    const y = (matrix.d * (frame.y + frame.height / 2) + matrix.f) * box.height / canvas.height;
    cropCenter.style.left = `${x}px`;
    cropCenter.style.top = `${y}px`;
  }

  function centerCrop(): void {
    if (!crop.rect || !crop.initial || !cropOffCenter()) return;
    cropFocus = crop.initial;
    pan = { x: 0, y: 0 };
    refresh(true);
    status(t.cropCentered);
  }

  function move(from: AffineMatrix, to: AffineMatrix, output: Size, duration: number): void {
    show(from, 'medium');
    const fromCx = from.e + from.a * output.width / 2;
    const toCx = to.e + to.a * output.width / 2;
    const fromCy = from.f + from.d * output.height / 2;
    const toCy = to.f + to.d * output.height / 2;
    let start: number | null = null;
    const step = (time: number): void => {
      if (start === null) start = time;
      const t = Math.min(1, Math.max(0, (time - start) / duration));
      if (t >= 1) {
        show(to, 'high');
        hooks.onMove();
        motion = null;
        placeCropCenter();
        return;
      }
      const k = springEase(t);
      // Geometric scale interpolation matches human logarithmic size perception while keeping the center steady.
      const a = from.a > 0 && to.a > 0 ? from.a * (to.a / from.a) ** k : from.a + (to.a - from.a) * k;
      const d = from.d > 0 && to.d > 0 ? from.d * (to.d / from.d) ** k : from.d + (to.d - from.d) * k;
      const e = fromCx + (toCx - fromCx) * k - a * output.width / 2;
      const f = fromCy + (toCy - fromCy) * k - d * output.height / 2;
      show({ a, b: 0, c: 0, d, e, f }, 'medium');
      hooks.onMove();
      motion = requestAnimationFrame(step);
    };
    motion = requestAnimationFrame(step);
  }

  /** Fits the view to the stage, the document, and the zoom level, at once or as a smooth move. */
  function refresh(animate = false, duration = 180, from: AffineMatrix = matrix): void {
    stopMotion();
    const active = context.session;
    if (active === null || context.disposed) return;
    active.pointers?.cancel();
    active.handles?.cancel();
    active.drawing?.cancel();
    const output = hooks.showOutputSize();
    const { width, height } = stage.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const density = window.devicePixelRatio || 1;
    if (width !== previewBounds.width || height !== previewBounds.height || density !== previewBounds.density) hooks.onResize();
    previewBounds = { width, height, density };
    const bitmapWidth = Math.max(1, Math.round(width * density));
    const bitmapHeight = Math.max(1, Math.round(height * density));
    const resized = canvas.width !== bitmapWidth || canvas.height !== bitmapHeight;
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    // In Crop the view frames the crop over the whole image, at the size the cropped image will
    // have; elsewhere it frames the output.
    if (!crop.rect) cropFocus = null;
    const focus = crop.rect ? cropFocus ?? crop.initial! : { x: 0, y: 0, ...output };
    const document = active.editor.state.document;
    let scale = zoom.value === 'fit' ? Math.min(Math.max(1, width - 16) / focus.width, Math.max(1, height - 16) / focus.height, 1) : Number(zoom.value);
    // In Resize, hold Fit zoom at the natural image's fit scale so both downscaling and upscaling
    // visibly scale the preview (upscaling extrapolates seamlessly behind the translucent chrome).
    if (context.tool === 'resize' && zoom.value === 'fit' && document.geometry.outputSize !== null) {
      const natural = naturalOutputSize(document);
      scale = Math.min(Math.max(1, width - 16) / natural.width, Math.max(1, height - 16) / natural.height, 1);
    }
    previewScale = scale;
    syncZoomButtons();
    zoom.options[0]!.textContent = zoom.value === 'fit' ? `${Math.round(scale * 100)}%` : t.zoomFit;
    if (zoom.value === 'fit') pan = { x: 0, y: 0 };
    const maxPanX = zoom.value === 'fit' ? 0 : Math.max(0, (focus.width * scale - width) / 2 + 48);
    const maxPanY = zoom.value === 'fit' ? 0 : Math.max(0, (focus.height * scale - height) / 2 + 48);
    panLimits = { x: maxPanX, y: maxPanY };
    pan.x = Math.max(-maxPanX, Math.min(maxPanX, pan.x));
    pan.y = Math.max(-maxPanY, Math.min(maxPanY, pan.y));
    stage.toggleAttribute('data-pan-ready', spaceHeld && zoom.value !== 'fit' && (maxPanX > 0 || maxPanY > 0));
    // CSS pixels and backing pixels can differ, including from rounded DPR sizes.
    const scaleX = scale * bitmapWidth / width;
    const scaleY = scale * bitmapHeight / height;
    const next = {
      a: scaleX, b: 0, c: 0, d: scaleY,
      e: bitmapWidth / 2 - (focus.x + focus.width / 2) * scaleX + pan.x * bitmapWidth / width,
      f: bitmapHeight / 2 - (focus.y + focus.height / 2) * scaleY + pan.y * bitmapHeight / height,
    };
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const sameViewport = Math.abs(from.a - next.a) < 1e-6 && Math.abs(from.d - next.d) < 1e-6 &&
      Math.abs(from.e - next.e) < 1e-6 && Math.abs(from.f - next.f) < 1e-6;
    if (animate && !resized && !reduceMotion && !sameViewport) move(from, next, output, duration);
    else show(next);
    placeCropCenter();
    active.inlineText?.sync();
    hooks.onRefresh();
  }

  function watchDensity(): void {
    // A display change can alter density without resizing the CSS viewport.
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener('change', () => {
      watchDensity();
      refresh();
    }, { once: true, signal: listen.signal });
  }

  function endPan(pointerId?: number): void {
    if (!panGesture || (pointerId !== undefined && panGesture.pointerId !== pointerId)) return;
    const id = panGesture.pointerId;
    panGesture = null;
    stage.removeAttribute('data-panning');
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }

  function releaseSpace(): void {
    spaceHeld = false;
    stage.removeAttribute('data-pan-ready');
  }

  // New input ends a refit in progress, so the frame is where the pointer expects it.
  stage.addEventListener('pointerdown', () => { if (motion !== null) refresh(); }, { ...listen, capture: true });
  // Zoomed panning (Space + drag, middle-mouse drag, or wheel) and Ctrl/pinch wheel zoom.
  stage.addEventListener('pointerdown', event => {
    if (context.disposed || !context.session || hooks.isComparing() || zoom.value === 'fit') return;
    const middle = event.button === 1;
    const spaceDrag = event.button === 0 && event.isPrimary && spaceHeld;
    if (!middle && !spaceDrag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    panGesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startPanX: pan.x, startPanY: pan.y };
    stage.setPointerCapture(event.pointerId);
    stage.setAttribute('data-panning', '');
  }, { ...listen, capture: true });
  stage.addEventListener('pointermove', event => {
    if (!panGesture || panGesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    pan.x = panGesture.startPanX + (event.clientX - panGesture.startX);
    pan.y = panGesture.startPanY + (event.clientY - panGesture.startY);
    refresh();
  }, listen);
  stage.addEventListener('pointerup', event => endPan(event.pointerId), listen);
  stage.addEventListener('pointercancel', event => endPan(event.pointerId), listen);
  stage.addEventListener('lostpointercapture', event => endPan(event.pointerId), listen);
  stage.addEventListener('wheel', event => {
    // A crop-only editor has no zoom: the view always frames the crop.
    if (context.disposed || !context.session || hooks.isComparing() || cropOnly) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      wheelZoomAccum += event.deltaY;
      if (Math.abs(wheelZoomAccum) < 24) return;
      const stepIn = wheelZoomAccum < 0;
      wheelZoomAccum = 0;
      stepZoom(stepIn);
    } else if (zoom.value !== 'fit' && (panLimits.x > 0 || panLimits.y > 0)) {
      event.preventDefault();
      pan.x -= event.deltaX;
      pan.y -= event.deltaY;
      refresh();
    }
  }, { ...listen, passive: false });
  // Space-to-pan when focus is in the editor, except where Space types or presses.
  root.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    const target = event.composedPath()[0] ?? null;
    if (keyEvent.key !== ' ' || keyEvent.repeat || keyEvent.defaultPrevented || isEditableTarget(target) ||
      target instanceof HTMLButtonElement || target instanceof HTMLSelectElement) return;
    if (!context.session || zoom.value === 'fit') return;
    keyEvent.preventDefault();
    spaceHeld = true;
    stage.setAttribute('data-pan-ready', '');
  }, listen);
  window.addEventListener('keyup', event => { if (event.key === ' ' && spaceHeld) releaseSpace(); }, listen);
  zoom.addEventListener('change', () => refresh(), listen);
  for (const button of zoomButtons) button.addEventListener('click', () => stepZoom(button.dataset.zoomStep === '1'), listen);
  // In Crop, Enter centers an applied crop the view has not caught up with, from anywhere but a
  // form control. It runs first so the canvas's text-editing Enter does not take it.
  root.addEventListener('keydown', event => {
    const { key, defaultPrevented, isComposing } = event as KeyboardEvent;
    const target = event.composedPath()[0];
    if (key !== 'Enter' || defaultPrevented || isComposing || !cropOffCenter()) return;
    if (target instanceof Element && target.closest('input, select, textarea, button, [contenteditable]')) return;
    event.preventDefault();
    centerCrop();
  }, { ...listen, capture: true });
  cropCenter.addEventListener('click', () => { centerCrop(); canvas.focus({ preventScroll: true }); }, listen);
  // A gesture can end without changing the frame; show its actions again either way.
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'keyup', 'blur']) cropOverlay.addEventListener(type, () => placeCropCenter(), listen);
  window.addEventListener('resize', () => refresh(), listen);
  watchDensity();
  const observer = new ResizeObserver(() => refresh());
  observer.observe(stage);

  return {
    /** Maps output pixels to the preview canvas's pixels. */
    get matrix(): AffineMatrix { return matrix; },
    /** The stage's size in CSS pixels when the view was last fitted. */
    get bounds(): Size { return previewBounds; },
    refresh,
    /** Fits a changed output size, easing from the pixels now on screen. */
    refreshFrom(before: Size, after: Size): void {
      // Maps the current on-canvas image rectangle into the new output coordinate space so a size
      // change starts from the exact pixels on screen and eases smoothly to the target viewport.
      refresh(true, 380, {
        a: matrix.a * before.width / after.width,
        b: 0,
        c: 0,
        d: matrix.d * before.height / after.height,
        e: matrix.e,
        f: matrix.f,
      });
    },
    renderOverflow,
    placeCropCenter,
    resetPan(): void { pan = { x: 0, y: 0 }; },
    /** Returns to Fit, with nothing left of the last image's view. */
    reset(): void {
      cropFocus = null;
      pan = { x: 0, y: 0 };
      zoom.value = 'fit';
    },
    /** Begins or resyncs the crop frame; a new orientation or visit centers the view on it. */
    beginCrop(refocus: boolean): void {
      if (!context.session) return;
      crop.begin(context.session.editor.state.document);
      if (refocus || !cropFocus) cropFocus = crop.initial;
    },
    /** Ends a pan and forgets a held Space, as when the window loses focus. */
    release(): void {
      endPan();
      releaseSpace();
    },
    sync(): void {
      zoom.disabled = context.session === null;
      syncZoomButtons();
      if (!overflowCanvas.hidden) scheduleOverflow();
      placeCropCenter();
    },
    /** Clears the image from behind the editor's chrome when it closes. */
    clearOverflow(): void {
      cancelOverflow();
      overflowCanvas.hidden = true;
    },
    dispose(): void {
      cancelOverflow();
      stopMotion();
      endPan();
      observer.disconnect();
    },
  };
}
