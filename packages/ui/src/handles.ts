import { invertMatrix, multiplyMatrices, transformPoint } from '@onwrite/quadro-core';
import type { AffineMatrix, LineAnnotation, RectangleAnnotation } from '@onwrite/quadro-core';
import type { EditorController } from '@onwrite/quadro-browser';
import { handleKey, keyHandled } from './keys.js';

type Corner = 'nw' | 'ne' | 'se' | 'sw';
type Handle =
  | { kind: 'rectangle'; corner: Corner; node: RectangleAnnotation }
  | { kind: 'line'; endpoint: 'start' | 'end'; node: LineAnnotation };

/** Shape handles edit local geometry inside one history transaction. */
export function bindAnnotationHandles(
  svg: SVGSVGElement,
  editor: EditorController,
  getViewport: () => AffineMatrix,
  onError: (error: unknown) => void,
) {
  const events = new AbortController();
  let disposed = false;
  let gesture: (Handle & {
    pointerId: number;
    x: number;
    y: number;
    mapping: AffineMatrix;
    inverse: AffineMatrix;
  }) | null = null;

  function mapping(node: RectangleAnnotation | LineAnnotation): AffineMatrix {
    const screen = svg.getScreenCTM();
    if (!svg.isConnected || !screen) throw new Error('Annotation handles must be visible.');
    return multiplyMatrices(screen, multiplyMatrices(getViewport(), node.transform));
  }

  function release(pointerId: number): void {
    if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
  }

  function finish(commit: boolean): void {
    const current = gesture;
    if (!current) return;
    gesture = null;
    try {
      if (editor.state.isTransactionActive) {
        if (commit) editor.commitTransaction();
        else editor.cancelTransaction();
      }
    } finally { release(current.pointerId); }
  }

  function cancel(): void {
    try { finish(false); } catch (error) { onError(error); }
  }

  const unsubscribe = editor.subscribe((state) => {
    if (gesture && !state.isTransactionActive) {
      const { pointerId } = gesture;
      gesture = null;
      release(pointerId);
    }
  });

  function getHandle(target: EventTarget | null): Handle | null {
    if (!(target instanceof Element)) return null;
    const node = editor.state.document.annotations.find((annotation) => annotation.id === editor.state.selectedAnnotationId);
    if (node?.type === 'rectangle') {
      const corner = target.closest('[data-resize-corner]')?.getAttribute('data-resize-corner');
      if (corner === 'nw' || corner === 'ne' || corner === 'se' || corner === 'sw') {
        return { kind: 'rectangle', corner, node };
      }
    } else if (node?.type === 'line') {
      const endpoint = target.closest('[data-line-endpoint]')?.getAttribute('data-line-endpoint');
      if (endpoint === 'start' || endpoint === 'end') return { kind: 'line', endpoint, node };
    }
    return null;
  }

  function down(event: PointerEvent): void {
    if (disposed || gesture || event.defaultPrevented || !event.isPrimary || event.button !== 0 || editor.state.isTransactionActive) return;
    const handle = getHandle(event.target);
    if (!handle) return;
    try {
      const matrix = mapping(handle.node);
      if (handle.kind === 'line') {
        // Overlapping hit targets must still let users grab either endpoint.
        const start = transformPoint(handle.node.start, matrix);
        const end = transformPoint(handle.node.end, matrix);
        const startDistance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        const endDistance = Math.hypot(event.clientX - end.x, event.clientY - end.y);
        handle.endpoint = startDistance < endDistance ? 'start' : 'end';
      }
      gesture = { ...handle, pointerId: event.pointerId, x: event.clientX, y: event.clientY, mapping: matrix, inverse: invertMatrix(matrix) };
      editor.beginTransaction();
      if (!gesture) return;
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } catch (error) { cancel(); onError(error); }
  }

  function update(event: PointerEvent, commit: boolean): void {
    const current = gesture;
    if (!current || event.pointerId !== current.pointerId || disposed) return;
    try {
      if (!commit && (event.buttons & 1) === 0) { cancel(); return; }
      const matrix = mapping(current.node);
      if (Object.keys(matrix).some((key) => matrix[key as keyof AffineMatrix] !== current.mapping[key as keyof AffineMatrix])) {
        cancel();
        return;
      }
      // Use the original geometry and a displacement, including the grab offset.
      const x = event.clientX - current.x;
      const y = event.clientY - current.y;
      const dx = current.inverse.a * x + current.inverse.c * y;
      const dy = current.inverse.b * x + current.inverse.d * y;
      if (current.kind === 'rectangle') {
        const rect = current.node.rect;
        const west = current.corner === 'nw' || current.corner === 'sw';
        const north = current.corner === 'nw' || current.corner === 'ne';
        const width = Math.max(Math.min(1, rect.width), rect.width + (west ? -dx : dx));
        const height = Math.max(Math.min(1, rect.height), rect.height + (north ? -dy : dy));
        editor.updateAnnotation({ ...current.node, rect: {
          x: rect.x + (west ? rect.width - width : 0),
          y: rect.y + (north ? rect.height - height : 0), width, height,
        } });
      } else {
        const original = current.node[current.endpoint];
        const fixed = current.node[current.endpoint === 'start' ? 'end' : 'start'];
        const moved = { x: original.x + dx, y: original.y + dy };
        // Exact overlap retains the last valid draft; endpoints can cross freely.
        if (moved.x !== fixed.x || moved.y !== fixed.y) {
          editor.updateAnnotation({ ...current.node, [current.endpoint]: moved });
        }
      }
      event.preventDefault();
      if (commit && gesture === current) finish(true);
    } catch (error) { cancel(); onError(error); }
  }

  const listen = { signal: events.signal };
  svg.addEventListener('pointerdown', down, listen);
  svg.addEventListener('pointermove', (event) => update(event, false), listen);
  svg.addEventListener('pointerup', (event) => { if (event.button === 0) update(event, true); }, listen);
  const aborted = (event: PointerEvent): void => { if (gesture?.pointerId === event.pointerId) cancel(); };
  svg.addEventListener('pointercancel', aborted, listen);
  svg.addEventListener('lostpointercapture', aborted, listen);
  svg.ownerDocument.addEventListener('lostpointercapture', (event) => {
    if (event.target === svg.ownerDocument && !svg.hasPointerCapture(event.pointerId)) aborted(event);
  }, { ...listen, capture: true });
  svg.getRootNode().addEventListener('keydown', (event) => {
    const key = event as KeyboardEvent;
    if (key.key === 'Escape' && gesture && !keyHandled(key)) { handleKey(key); cancel(); }
  }, listen);
  svg.ownerDocument.defaultView?.addEventListener('blur', cancel, listen);

  return {
    cancel,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      events.abort();
      unsubscribe();
      cancel();
    },
  };
}
