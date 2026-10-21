import { identityMatrix, invertMatrix, multiplyMatrices, planImageTransform, transformPoint } from '@image-editor/core';
import type { AffineMatrix, LineAnnotation, Point } from '@image-editor/core';
import type { EditorController } from '@image-editor/browser';
import { hitTestAnnotation } from '@image-editor/browser';
import { defaultShapeColor } from './annotation-controls.js';

/** Drawing mode is UI state; only valid line drafts enter the document. */
export function bindLineDrawing(
  svg: SVGSVGElement,
  editor: EditorController,
  getViewport: () => AffineMatrix,
  onError: (error: unknown) => void,
  onModeChange: (enabled: boolean) => void,
) {
  const events = new AbortController();
  let enabled = false;
  let disposed = false;
  let gesture: {
    pointerId: number;
    previousSelection: string | null;
    clickSelection: string | null;
    line: LineAnnotation;
    hasDraft: boolean;
    mapping: AffineMatrix;
    inverse: AffineMatrix;
    plan: ReturnType<typeof planImageTransform>;
  } | null = null;

  function mapping(): AffineMatrix {
    const screen = svg.getScreenCTM();
    if (!svg.isConnected || !screen) throw new Error('Drawing surface must be visible.');
    return multiplyMatrices(screen, getViewport());
  }

  function release(pointerId: number): void {
    if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
  }

  function finish(commit: boolean): void {
    const current = gesture;
    if (!current) return;
    gesture = null;
    try {
      if (commit && current.hasDraft) editor.commitTransaction();
      else {
        editor.cancelTransaction();
        editor.selectAnnotation(commit ? current.clickSelection : current.previousSelection);
      }
    } finally { release(current.pointerId); }
  }

  function cancel(): void {
    try { finish(false); } catch (error) { onError(error); }
  }

  function setEnabled(value: boolean): void {
    if (disposed || enabled === value) return;
    cancel();
    enabled = value;
    svg.toggleAttribute('data-drawing-line', enabled);
    if (enabled) editor.selectAnnotation(null);
    onModeChange(enabled);
  }

  const unsubscribe = editor.subscribe(state => {
    // Never finish a replacement transaction after someone cancels this draft.
    if (gesture && !state.isTransactionActive) {
      const { pointerId } = gesture;
      gesture = null;
      release(pointerId);
    }
  });

  function down(event: PointerEvent): void {
    if (disposed || !enabled || gesture || event.defaultPrevented || !event.isPrimary || event.button !== 0 || editor.state.isTransactionActive) return;
    try {
      const matrix = mapping();
      const inverse = invertMatrix(matrix);
      const start = transformPoint({ x: event.clientX, y: event.clientY }, inverse);
      const plan = planImageTransform(editor.state.document);
      const source = transformPoint(start, plan.outputToSource);
      const crop = plan.sourceRect;
      if (source.x < crop.x || source.y < crop.y || source.x > crop.x + crop.width || source.y > crop.y + crop.height) {
        editor.selectAnnotation(null);
        return;
      }
      gesture = {
        pointerId: event.pointerId, previousSelection: editor.state.selectedAnnotationId,
        // A click picks visible paint; only a canceled gesture restores selection.
        clickSelection: hitTestAnnotation(editor.state.document, { x: event.clientX, y: event.clientY }, {
          outputToCanvas: matrix, tolerance: 6,
        }),
        line: { type: 'line', id: crypto.randomUUID(), transform: identityMatrix(), opacity: 1,
          start, end: start, stroke: { color: defaultShapeColor,
            width: Math.max(1, Math.min(plan.outputSize.width, plan.outputSize.height) * 0.008) } },
        hasDraft: false, mapping: matrix, inverse, plan,
      };
      // Keep the zero-length starting point out of the serializable document.
      editor.beginTransaction();
      if (!gesture) return;
      editor.selectAnnotation(null);
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } catch (error) { cancel(); onError(error); }
  }

  function endpoint(event: PointerEvent, current: NonNullable<typeof gesture>): Point {
    const output = transformPoint({ x: event.clientX, y: event.clientY }, current.inverse);
    const source = transformPoint(output, current.plan.outputToSource);
    const crop = current.plan.sourceRect;
    // Clamp in source space so rotated image corners obey the same footprint.
    return transformPoint({
      x: Math.max(crop.x, Math.min(crop.x + crop.width, source.x)),
      y: Math.max(crop.y, Math.min(crop.y + crop.height, source.y)),
    }, current.plan.sourceToOutput);
  }

  function update(event: PointerEvent, commit: boolean): void {
    const current = gesture;
    if (!current || disposed || event.pointerId !== current.pointerId) return;
    try {
      if (!commit && (event.buttons & 1) === 0) { cancel(); return; }
      const matrix = mapping();
      if (Object.keys(matrix).some(key => matrix[key as keyof AffineMatrix] !== current.mapping[key as keyof AffineMatrix])) {
        cancel();
        return;
      }
      const end = endpoint(event, current);
      const startScreen = transformPoint(current.line.start, matrix);
      const endScreen = transformPoint(end, matrix);
      // Ignore click jitter consistently across zoom and display density.
      if (Math.hypot(endScreen.x - startScreen.x, endScreen.y - startScreen.y) < 3) {
        if (current.hasDraft) {
          current.hasDraft = false;
          editor.removeAnnotation(current.line.id);
        }
      } else {
        const line = { ...current.line, end };
        if (current.hasDraft) editor.updateAnnotation(line);
        else {
          current.hasDraft = true;
          editor.addAnnotation(line);
        }
        if (gesture !== current) return;
        editor.selectAnnotation(line.id);
      }
      event.preventDefault();
      if (commit && gesture === current) finish(true);
    } catch (error) { cancel(); onError(error); }
  }

  const listen = { signal: events.signal };
  svg.addEventListener('pointerdown', down, listen);
  svg.addEventListener('pointermove', event => update(event, false), listen);
  svg.addEventListener('pointerup', event => { if (event.button === 0) update(event, true); }, listen);
  const aborted = (event: PointerEvent): void => { if (gesture?.pointerId === event.pointerId) cancel(); };
  svg.addEventListener('pointercancel', aborted, listen);
  svg.addEventListener('lostpointercapture', aborted, listen);
  svg.ownerDocument.addEventListener('lostpointercapture', event => {
    if (event.target === svg.ownerDocument && !svg.hasPointerCapture(event.pointerId)) aborted(event);
  }, { ...listen, capture: true });
  svg.ownerDocument.defaultView?.addEventListener('blur', cancel, listen);
  svg.getRootNode().addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (key.key === 'Escape' && enabled && !key.defaultPrevented && !key.isComposing) {
      key.preventDefault();
      setEnabled(false);
    }
  }, listen);

  return {
    get isEnabled(): boolean { return enabled; },
    setEnabled,
    cancel,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      events.abort();
      unsubscribe();
      cancel();
      enabled = false;
      svg.removeAttribute('data-drawing-line');
    },
  };
}
