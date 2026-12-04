import {
  identityMatrix, intersectRects, invertMatrix, multiplyMatrices, planImageTransform, transformRect, updateImageGeometry,
} from '@onwrite/quadro-core';
import type { AffineMatrix, ImageDocument, Rect, Size } from '@onwrite/quadro-core';

type Corner = 'nw' | 'ne' | 'se' | 'sw';
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
// Quarter-turn mappings are exact up to floating-point noise; keep frame edges readable.
const snap = (value: number): number => Math.round(value * 1e6) / 1e6;
const sameRect = (a: Rect, b: Rect): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** The whole image, uncropped and at natural size, as the crop tool shows it. Matches the
 * controller's `uncropped` preview. */
export function uncroppedDocument(document: ImageDocument): ImageDocument {
  const { width, height } = document.source;
  return updateImageGeometry(document, { crop: { x: 0, y: 0, width, height }, outputSize: null });
}

/**
 * The crop frame over the whole image, in its uncropped output coordinates. A released drag or
 * an entered field reports the new source crop through `onCommit`; the caller applies it and
 * calls `begin` again with the updated document.
 */
export function createCropOverlay(svg: SVGSVGElement, onChange: (rect: Rect | null) => void, onError: (error: unknown) => void,
  onCommit: (sourceRect: Rect, rect: Rect) => void) {
  svg.innerHTML = `<rect width="100%" height="100%" fill="transparent" />
    <path data-crop-shade fill="#121216cc" fill-rule="evenodd" pointer-events="none" />
    <rect data-crop-frame fill="transparent" stroke="white" stroke-width="1" vector-effect="non-scaling-stroke" />
    <path data-crop-grid fill="none" stroke="white" stroke-opacity=".5" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none" />
    ${['nw', 'ne', 'se', 'sw'].map(corner => `<g data-crop-corner="${corner}">
      <ellipse fill="transparent" /><ellipse fill="white" stroke="#3f3f49" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none" />
    </g>`).join('')}`;
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const frame = svg.querySelector('[data-crop-frame]')!;
  const shade = svg.querySelector('[data-crop-shade]')!;
  const grid = svg.querySelector('[data-crop-grid]')!;
  const events = new AbortController();
  let plan: ReturnType<typeof planImageTransform> | null = null;
  let rect: Rect | null = null;
  // The frame as the document has it; drags start from and are compared with it.
  let initial: Rect | null = null;
  let viewport = identityMatrix();
  let size: Size = { width: 1, height: 1 };
  let disposed = false;
  let gesture: {
    pointerId: number; corner: Corner | null; original: Rect;
    x: number; y: number; mapping: AffineMatrix; inverse: AffineMatrix;
  } | null = null;

  function draw(): void {
    svg.toggleAttribute('hidden', rect === null);
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    if (!rect) return;
    const mapped = transformRect(rect, viewport);
    const { x, y, width, height } = mapped;
    for (const key of ['x', 'y', 'width', 'height'] as const) frame.setAttribute(key, String(mapped[key]));
    // Dim only the image outside the frame; the stage around the image keeps its background.
    const image = plan ? transformRect({ x: 0, y: 0, ...plan.outputSize }, viewport) : mapped;
    shade.setAttribute('d', `M ${image.x} ${image.y} h ${image.width} v ${image.height} h ${-image.width} Z M ${x} ${y} v ${height} h ${width} v ${-height} Z`);
    grid.setAttribute('d', [1, 2].map(part => `M ${x + width * part / 3} ${y} v ${height} M ${x} ${y + height * part / 3} h ${width}`).join(' '));
    const bounds = svg.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    for (const handle of svg.querySelectorAll('[data-crop-corner]')) {
      const corner = handle.getAttribute('data-crop-corner')!;
      handle.setAttribute('transform', `translate(${x + (corner.endsWith('e') ? width : 0)} ${y + (corner.startsWith('s') ? height : 0)})`);
      for (const [index, ellipse] of Array.from(handle.querySelectorAll('ellipse')).entries()) {
        ellipse.setAttribute('rx', String(size.width / bounds.width * (index === 0 ? 12 : 5)));
        ellipse.setAttribute('ry', String(size.height / bounds.height * (index === 0 ? 12 : 5)));
      }
    }
  }

  function publish(next: Rect): void { rect = next; draw(); onChange(rect); }

  function finishGesture(cancel: boolean): void {
    const current = gesture;
    if (!current) return;
    gesture = null;
    svg.removeAttribute('data-dragging');
    if (svg.hasPointerCapture(current.pointerId)) svg.releasePointerCapture(current.pointerId);
    if (cancel) publish(current.original);
    else commit();
  }

  function sourceRectOf(frame: Rect): Rect {
    if (!plan) throw new Error('Crop has not begun.');
    if (frame.x === 0 && frame.y === 0 && frame.width === plan.outputSize.width && frame.height === plan.outputSize.height) return plan.sourceRect;
    const sourceRect = intersectRects(transformRect(frame, plan.outputToSource), plan.sourceRect);
    if (!sourceRect) throw new RangeError('The crop must overlap the image.');
    return sourceRect;
  }

  function commit(): void {
    if (!rect || !initial || sameRect(rect, initial)) return;
    try { onCommit(sourceRectOf(rect), rect); } catch (error) { onError(error); }
  }

  function end(): void {
    if (!rect) return;
    finishGesture(true);
    rect = null;
    initial = null;
    plan = null;
    draw();
    onChange(null);
  }

  function mapping(): AffineMatrix {
    const screen = svg.getScreenCTM();
    if (!svg.isConnected || !screen) throw new Error('Crop controls must be visible.');
    return multiplyMatrices(screen, viewport);
  }

  function down(event: PointerEvent): void {
    if (disposed || !rect || gesture || !event.isPrimary || event.button !== 0 || event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    const corner = target?.closest('[data-crop-corner]')?.getAttribute('data-crop-corner');
    if (corner !== 'nw' && corner !== 'ne' && corner !== 'se' && corner !== 'sw' && !target?.closest('[data-crop-frame]')) return;
    try {
      const matrix = mapping();
      gesture = { pointerId: event.pointerId, corner: (corner as Corner | undefined) ?? null, original: rect,
        x: event.clientX, y: event.clientY, mapping: matrix, inverse: invertMatrix(matrix) };
      svg.setPointerCapture(event.pointerId);
      // The thirds grid shows only while the frame is dragged, so the idle frame stays clean.
      svg.setAttribute('data-dragging', '');
      event.preventDefault();
    } catch (error) { finishGesture(true); onError(error); }
  }

  function update(event: PointerEvent, finish: boolean): void {
    const current = gesture;
    if (!current || !plan || disposed || event.pointerId !== current.pointerId) return;
    try {
      const matrix = mapping();
      if ((!finish && (event.buttons & 1) === 0) || Object.keys(matrix).some(key => matrix[key as keyof AffineMatrix] !== current.mapping[key as keyof AffineMatrix])) {
        finishGesture(true);
        return;
      }
      const x = event.clientX - current.x;
      const y = event.clientY - current.y;
      const dx = Math.round(current.inverse.a * x + current.inverse.c * y);
      const dy = Math.round(current.inverse.b * x + current.inverse.d * y);
      const original = current.original;
      const bounds = plan.outputSize;
      if (current.corner === null) {
        publish({ ...original, x: clamp(original.x + dx, 0, bounds.width - original.width), y: clamp(original.y + dy, 0, bounds.height - original.height) });
      } else {
        const west = current.corner.endsWith('w');
        const north = current.corner.startsWith('n');
        const left = west ? clamp(original.x + dx, 0, original.x + original.width - 1) : original.x;
        const top = north ? clamp(original.y + dy, 0, original.y + original.height - 1) : original.y;
        const right = west ? original.x + original.width : clamp(original.x + original.width + dx, original.x + 1, bounds.width);
        const bottom = north ? original.y + original.height : clamp(original.y + original.height + dy, original.y + 1, bounds.height);
        publish({ x: left, y: top, width: right - left, height: bottom - top });
      }
      event.preventDefault();
      if (finish) finishGesture(false);
    } catch (error) { finishGesture(true); onError(error); }
  }

  const listen = { signal: events.signal };
  svg.addEventListener('pointerdown', down, listen);
  svg.addEventListener('pointermove', event => update(event, false), listen);
  svg.addEventListener('pointerup', event => { if (event.button === 0) update(event, true); }, listen);
  const cancelPointer = (event: PointerEvent): void => { if (gesture?.pointerId === event.pointerId) finishGesture(true); };
  svg.addEventListener('pointercancel', cancelPointer, listen);
  svg.addEventListener('lostpointercapture', cancelPointer, listen);
  svg.ownerDocument.addEventListener('lostpointercapture', event => {
    if (event.target === svg.ownerDocument && !svg.hasPointerCapture(event.pointerId)) cancelPointer(event);
  }, { ...listen, capture: true });
  svg.ownerDocument.defaultView?.addEventListener('blur', () => finishGesture(true), listen);

  return {
    cancelGesture(): boolean {
      if (!gesture) return false;
      finishGesture(true);
      return true;
    },
    get rect(): Rect | null { return rect; },
    /** The document's crop as a frame, while cropping. */
    get initial(): Rect | null { return initial; },
    /** The whole image's size in frame coordinates, while cropping. */
    get bounds(): Size | null { return plan?.outputSize ?? null; },
    /** Shows the document's crop as a frame over the whole image. */
    begin(document: ImageDocument): void {
      if (disposed) return;
      finishGesture(true);
      plan = planImageTransform(uncroppedDocument(document));
      const mapped = transformRect(document.geometry.crop, plan.sourceToOutput);
      initial = { x: snap(mapped.x), y: snap(mapped.y), width: snap(mapped.width), height: snap(mapped.height) };
      publish(initial);
    },
    setRect(patch: Partial<Rect>): void {
      if (!rect || !plan || disposed) return;
      finishGesture(true);
      if (!Object.values(patch).every(Number.isFinite)) throw new RangeError('Enter a finite crop position or size.');
      const bounds = plan.outputSize;
      let { x, y, width, height } = rect;
      // X and Y set where the crop starts: the frame keeps its size where it fits and otherwise shrinks
      // to stay inside the image. Width and height grow only into the pixels past that corner.
      if (patch.x !== undefined) { x = clamp(Math.round(patch.x), 0, bounds.width - 1); width = Math.min(width, bounds.width - x); }
      if (patch.y !== undefined) { y = clamp(Math.round(patch.y), 0, bounds.height - 1); height = Math.min(height, bounds.height - y); }
      if (patch.width !== undefined) width = clamp(Math.round(patch.width), 1, bounds.width - x);
      if (patch.height !== undefined) height = clamp(Math.round(patch.height), 1, bounds.height - y);
      publish({ x, y, width, height });
      commit();
    },
    update(outputToCanvas: AffineMatrix, canvasSize: Size): void {
      finishGesture(true);
      viewport = outputToCanvas;
      size = { width: canvasSize.width, height: canvasSize.height };
      draw();
    },
    end,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      events.abort();
      end();
    },
  };
}
