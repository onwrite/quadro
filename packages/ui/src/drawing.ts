import { identityMatrix, invertMatrix, multiplyMatrices, planImageTransform, transformPoint } from '@onwrite/quadro-core';
import type { AffineMatrix, AnnotationColor, AnnotationStroke, LineAnnotation, PathAnnotation, Point, RectangleAnnotation } from '@onwrite/quadro-core';
import type { EditorController } from '@onwrite/quadro-browser';
import { hitTestAnnotation } from '@onwrite/quadro-browser';
import { defaultMarkerColor, defaultShapeColor, defaultShapeFill } from './annotation-controls.js';
import type { ShapeStyleChange } from './annotation-controls.js';
import { handleKey, keyHandled } from './keys.js';

export type DrawingTool = 'path' | 'line' | 'rectangle';

export interface DrawingStyle {
  width: { factor: number } | { pixels: number };
  stroke: AnnotationColor;
  fill: AnnotationColor;
  fillEnabled: boolean;
}

type Gesture = {
  pointerId: number;
  previousSelection: string | null;
  mapping: AffineMatrix;
} & ({ action: 'move' } | {
  action: 'draw';
  tool: DrawingTool;
  id: string;
  start: Point;
  points: Point[];
  lastScreen: Point;
  stroke: AnnotationStroke;
  fill: AnnotationColor | null;
  hasDraft: boolean;
  inverse: AffineMatrix;
  plan: ReturnType<typeof planImageTransform>;
});

/** Drags on visible annotations move them; empty image space starts a shape or marker stroke. */
export function bindShapeDrawing(
  svg: SVGSVGElement,
  editor: EditorController,
  getViewport: () => AffineMatrix,
  onError: (error: unknown) => void,
  onToolChange: (tool: DrawingTool | null) => void,
) {
  const events = new AbortController();
  const brushCursor = svg.querySelector<SVGGElement>('[data-brush-cursor]');
  let tool: DrawingTool | null = null;
  let disposed = false;
  let gesture: Gesture | null = null;
  // Explicit choices survive selection, history, and tool changes within this image.
  const styles: Record<DrawingTool, DrawingStyle> = {
    path: { width: { factor: 1.5 }, stroke: defaultMarkerColor, fill: defaultShapeFill, fillEnabled: false },
    line: { width: { factor: 1 }, stroke: defaultShapeColor, fill: defaultShapeFill, fillEnabled: false },
    rectangle: { width: { factor: 1 }, stroke: defaultShapeColor, fill: defaultShapeFill, fillEnabled: true },
  };

  function setStyle(type: DrawingTool, change: ShapeStyleChange): void {
    const style = styles[type];
    switch (change.property) {
      case 'width': style.width = { ...change.value }; break;
      case 'strokeColor': style.stroke = { ...style.stroke, ...change.value }; break;
      case 'strokeAlpha': style.stroke = { ...style.stroke, a: change.value }; break;
      case 'fillColor': style.fill = { ...style.fill, ...change.value }; break;
      case 'fillAlpha': style.fill = { ...style.fill, a: change.value }; break;
      case 'fillEnabled': style.fillEnabled = change.value; break;
    }
  }

  function getStyle(type: DrawingTool): Readonly<DrawingStyle> {
    return styles[type];
  }

  function hideBrush(): void {
    brushCursor?.setAttribute('visibility', 'hidden');
    svg.removeAttribute('data-brush-visible');
  }

  function updateBrush(clientX: number, clientY: number): void {
    if (!brushCursor || disposed || tool !== 'path' || gesture?.action === 'move') {
      hideBrush();
      return;
    }
    const screen = svg.getScreenCTM();
    if (!svg.isConnected || !screen) { hideBrush(); return; }
    try {
      const viewport = getViewport();
      const matrix = multiplyMatrices(screen, viewport);
      const output = transformPoint({ x: clientX, y: clientY }, invertMatrix(matrix));
      const plan = planImageTransform(editor.state.document);
      const source = transformPoint(output, plan.outputToSource);
      const crop = plan.sourceRect;
      if (source.x < crop.x || source.y < crop.y || source.x > crop.x + crop.width || source.y > crop.y + crop.height) {
        hideBrush();
        return;
      }
      const style = styles.path;
      const width = 'factor' in style.width
        ? Math.max(1, Math.min(plan.outputSize.width, plan.outputSize.height) * .008) * style.width.factor
        : style.width.pixels;
      const center = transformPoint(output, viewport);
      const rx = Math.max(2, Math.hypot(viewport.a, viewport.b) * width / 2);
      const ry = Math.max(2, Math.hypot(viewport.c, viewport.d) * width / 2);
      const { r, g, b, a } = style.stroke;
      const fill = `rgb(${r} ${g} ${b} / ${Math.max(0.25, a)})`;
      for (const [index, ellipse] of Array.from(brushCursor.querySelectorAll('ellipse')).entries()) {
        ellipse.setAttribute('cx', String(center.x));
        ellipse.setAttribute('cy', String(center.y));
        ellipse.setAttribute('rx', String(rx));
        ellipse.setAttribute('ry', String(ry));
        if (index === 1) ellipse.setAttribute('fill', fill);
      }
      brushCursor.setAttribute('visibility', 'visible');
      svg.setAttribute('data-brush-visible', '');
    } catch { hideBrush(); }
  }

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
      if (commit && (current.action === 'move' || current.hasDraft)) editor.commitTransaction();
      else {
        editor.cancelTransaction();
        editor.selectAnnotation(commit ? null : current.previousSelection);
      }
    } finally { release(current.pointerId); }
  }

  function cancel(): void {
    try { finish(false); } catch (error) { onError(error); }
  }

  function setTool(value: DrawingTool | null): void {
    if (disposed || tool === value) return;
    cancel();
    tool = value;
    if (tool) svg.setAttribute('data-drawing-shape', tool);
    else svg.removeAttribute('data-drawing-shape');
    if (tool !== 'path') hideBrush();
    if (tool) editor.selectAnnotation(null);
    onToolChange(tool);
  }

  const unsubscribe = editor.subscribe(state => {
    // Never finish a replacement transaction after someone cancels this gesture.
    if (gesture && !state.isTransactionActive) {
      const { pointerId } = gesture;
      gesture = null;
      release(pointerId);
    }
  });

  function down(event: PointerEvent): void {
    if (disposed || tool === null || gesture || event.defaultPrevented || !event.isPrimary || event.button !== 0 || editor.state.isTransactionActive) return;
    try {
      const matrix = mapping();
      const inverse = invertMatrix(matrix);
      const point = { x: event.clientX, y: event.clientY };
      const start = transformPoint(point, inverse);
      const plan = planImageTransform(editor.state.document);
      const source = transformPoint(start, plan.outputToSource);
      const crop = plan.sourceRect;
      if (source.x < crop.x || source.y < crop.y || source.x > crop.x + crop.width || source.y > crop.y + crop.height) {
        editor.selectAnnotation(null);
        return;
      }
      const hitOptions = { outputToCanvas: matrix, tolerance: 6 };
      const common = { pointerId: event.pointerId, previousSelection: editor.state.selectedAnnotationId, mapping: matrix };
      if (hitTestAnnotation(editor.state.document, point, hitOptions) !== null) {
        gesture = { ...common, action: 'move' };
        hideBrush();
        // Use the controller's drag semantics and history, including zoom/density mapping.
        editor.beginAnnotationDrag(point, hitOptions);
      } else {
        const style = styles[tool];
        const width = 'factor' in style.width
          ? Math.max(1, Math.min(plan.outputSize.width, plan.outputSize.height) * .008) * style.width.factor
          : style.width.pixels;
        gesture = { ...common, action: 'draw', tool, id: crypto.randomUUID(), start,
          points: [start], lastScreen: point,
          stroke: { color: style.stroke, width }, fill: style.fillEnabled ? style.fill : null,
          hasDraft: false, inverse, plan };
        // A starting point has no area or length; wait for a valid drag to add it.
        editor.beginTransaction();
        if (gesture) editor.selectAnnotation(null);
        if (tool === 'path') updateBrush(event.clientX, event.clientY);
      }
      if (!gesture) return;
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } catch (error) { cancel(); onError(error); }
  }

  function endpoint(event: PointerEvent, current: Extract<Gesture, { action: 'draw' }>): Point {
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
      if (current.action === 'move') {
        editor.updateAnnotationDrag({ x: event.clientX, y: event.clientY });
        event.preventDefault();
        if (commit && gesture === current) finish(true);
        return;
      }
      const end = endpoint(event, current);
      if (current.tool === 'path') {
        updateBrush(event.clientX, event.clientY);
        const step = Math.hypot(event.clientX - current.lastScreen.x, event.clientY - current.lastScreen.y);
        if (step >= 2 || (commit && current.hasDraft && step > 0)) {
          current.points.push(end);
          current.lastScreen = { x: event.clientX, y: event.clientY };
        }
        const shouldPaint = current.points.length >= 2 || (commit && current.previousSelection === null);
        if (shouldPaint) {
          const pathShape: PathAnnotation = {
            id: current.id, transform: identityMatrix(), opacity: 1,
            type: 'path', points: current.points, stroke: current.stroke,
          };
          if (current.hasDraft) editor.updateAnnotation(pathShape);
          else {
            current.hasDraft = true;
            editor.addAnnotation(pathShape);
          }
          if (gesture !== current) return;
          if (commit) editor.selectAnnotation(pathShape.id);
        }
        event.preventDefault();
        if (commit && gesture === current) finish(true);
        return;
      }
      const startScreen = transformPoint(current.start, matrix);
      const endScreen = transformPoint(end, matrix);
      const dx = end.x - current.start.x;
      const dy = end.y - current.start.y;
      // Ignore click jitter consistently across zoom and display density.
      const largeEnough = current.tool === 'line'
        ? Math.hypot(endScreen.x - startScreen.x, endScreen.y - startScreen.y) >= 3
        : Math.hypot(matrix.a * dx, matrix.b * dx) >= 3 && Math.hypot(matrix.c * dy, matrix.d * dy) >= 3;
      if (!largeEnough) {
        if (current.hasDraft) {
          current.hasDraft = false;
          editor.removeAnnotation(current.id);
        }
      } else {
        const common = { id: current.id, transform: identityMatrix(), opacity: 1, stroke: current.stroke };
        const shape: LineAnnotation | RectangleAnnotation = current.tool === 'line'
          ? { ...common, type: 'line', start: current.start, end }
          : { ...common, type: 'rectangle', fill: current.fill, rect: {
            x: Math.min(current.start.x, end.x), y: Math.min(current.start.y, end.y),
            width: Math.abs(dx), height: Math.abs(dy),
          } };
        if (current.hasDraft) editor.updateAnnotation(shape);
        else {
          current.hasDraft = true;
          editor.addAnnotation(shape);
        }
        if (gesture !== current) return;
        editor.selectAnnotation(shape.id);
      }
      event.preventDefault();
      if (commit && gesture === current) finish(true);
    } catch (error) { cancel(); onError(error); }
  }

  const listen = { signal: events.signal };
  svg.addEventListener('pointerdown', down, listen);
  svg.addEventListener('pointermove', event => {
    if (gesture) update(event, false);
    else if (tool === 'path' && event.pointerType !== 'touch') updateBrush(event.clientX, event.clientY);
  }, listen);
  svg.addEventListener('pointerleave', hideBrush, listen);
  svg.addEventListener('pointerup', event => { if (event.button === 0) update(event, true); }, listen);
  const aborted = (event: PointerEvent): void => { if (gesture?.pointerId === event.pointerId) cancel(); };
  svg.addEventListener('pointercancel', aborted, listen);
  svg.addEventListener('lostpointercapture', aborted, listen);
  svg.ownerDocument.addEventListener('lostpointercapture', event => {
    if (event.target === svg.ownerDocument && !svg.hasPointerCapture(event.pointerId)) aborted(event);
  }, { ...listen, capture: true });
  svg.ownerDocument.defaultView?.addEventListener('blur', () => { hideBrush(); cancel(); }, listen);
  svg.getRootNode().addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (key.key === 'Escape' && tool !== null && !keyHandled(key) && !key.isComposing) {
      handleKey(key);
      setTool(null);
    }
  }, listen);

  return {
    get tool(): DrawingTool | null { return tool; },
    setTool,
    setStyle,
    getStyle,
    cancel,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      events.abort();
      unsubscribe();
      hideBrush();
      cancel();
      tool = null;
      svg.removeAttribute('data-drawing-shape');
    },
  };
}
