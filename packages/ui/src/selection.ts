import { multiplyMatrices, planImageTransform, transformPoint, transformRect } from '@onwrite/quadro-core';
import type { AffineMatrix, ImageDocument, Point, Rect, Size } from '@onwrite/quadro-core';
import { measureAnnotationText } from '@onwrite/quadro-browser';

/** Clearance between a selected shape's painted edge and its outline, in CSS pixels. */
const outlineGap = 4;
/** Matches the editor's --selection value; SVG attributes cannot read CSS variables. */
const selectionColor = '#8b7bff';

function pathBounds(points: readonly Point[], halfStroke: number): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    if (point.x < minX) minX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.x > maxX) maxX = point.x;
    if (point.y > maxY) maxY = point.y;
  }
  return { x: minX - halfStroke, y: minY - halfStroke, width: Math.max(0, maxX - minX) + halfStroke * 2, height: Math.max(0, maxY - minY) + halfStroke * 2 };
}

/** Position a native button in CSS pixels, independently of image zoom or density. */
export function positionSelectionDelete(
  button: HTMLButtonElement,
  document: ImageDocument | null,
  selectedId: string | null,
  outputToCanvas: AffineMatrix,
  size: Size,
): void {
  const node = document?.annotations.find(annotation => annotation.id === selectedId);
  if (!document || !node || button.disabled) { button.hidden = true; return; }
  const style = getComputedStyle(button.parentElement!);
  const width = parseFloat(style.width), height = parseFloat(style.height);
  if (!(width > 0 && height > 0 && size.width > 0 && size.height > 0)) { button.hidden = true; return; }
  const canvasToCss = { a: width / size.width, b: 0, c: 0, d: height / size.height, e: 0, f: 0 };
  const viewport = multiplyMatrices(canvasToCss, outputToCanvas);
  const matrix = multiplyMatrices(viewport, node.transform);
  let bounds: Rect;
  if (node.type === 'line') {
    const start = transformPoint(node.start, matrix), end = transformPoint(node.end, matrix);
    bounds = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
  } else if (node.type === 'path') {
    bounds = transformRect(pathBounds(node.points, node.stroke.width / 2), matrix);
  } else {
    const local = node.type === 'rectangle' ? node.rect : measureAnnotationText(node.text, node.fontSize);
    bounds = transformRect(node.type === 'text'
      ? { ...local, x: local.x + node.position.x, y: local.y + node.position.y } : local, matrix);
  }
  // Use surrounding preview space too: clamping to a small image can put the
  // button directly over the selected object and prevent moving it.
  const visible = { x: 0, y: 0, width, height };
  button.hidden = false;
  const buttonWidth = button.offsetWidth, buttonHeight = button.offsetHeight;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const x = clamp(bounds.x + bounds.width / 2 - buttonWidth / 2, visible.x + 4, visible.x + visible.width - buttonWidth - 4);
  let y = bounds.y - buttonHeight - 14;
  if (y < visible.y + 4) y = bounds.y + bounds.height + 14;
  y = clamp(y, visible.y + 4, visible.y + visible.height - buttonHeight - 4);
  button.style.left = `${x}px`;
  button.style.top = `${y}px`;
}

/** Selection feedback. Geometry stays in the SDK's canvas bitmap space. */
export function createSelectionOverlay(svg: SVGSVGElement) {
  const clipId = `selection-${crypto.randomUUID()}`;
  svg.innerHTML = `<defs><clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><polygon /></clipPath></defs>
    <g clip-path="url(#${clipId})"><g data-outline visibility="hidden" fill="none">
      <path stroke="white" stroke-width="4" vector-effect="non-scaling-stroke" />
      <path stroke="${selectionColor}" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
    </g><g data-resize-handles visibility="hidden">${['nw', 'ne', 'se', 'sw'].map((corner) => `
      <g data-resize-corner="${corner}">
        <ellipse fill="transparent" stroke-width="0" pointer-events="visible" />
        <ellipse fill="white" stroke="${selectionColor}" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none" />
      </g>`).join('')}
    </g><g data-line-handles visibility="hidden">${['start', 'end'].map((endpoint) => `
      <g data-line-endpoint="${endpoint}">
        <ellipse fill="transparent" stroke-width="0" pointer-events="visible" />
        <ellipse fill="white" stroke="${selectionColor}" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none" />
      </g>`).join('')}
    </g><g data-brush-cursor visibility="hidden" pointer-events="none">
      <ellipse fill="none" stroke="rgba(0,0,0,.55)" stroke-width="3" vector-effect="non-scaling-stroke" />
      <ellipse fill="none" stroke="white" stroke-width="1.5" vector-effect="non-scaling-stroke" />
    </g></g>`;
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('pointer-events', 'none');
  const clip = svg.querySelector('polygon')!;
  const outline = svg.querySelector<SVGGElement>('[data-outline]')!;
  const paths = outline.querySelectorAll('path');
  const rectangleHandles = svg.querySelector<SVGGElement>('[data-resize-handles]')!;
  const lineHandles = svg.querySelector<SVGGElement>('[data-line-handles]')!;

  return (document: ImageDocument | null, selectedId: string | null, outputToCanvas: AffineMatrix, size: Size): void => {
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    const node = document?.annotations.find((annotation) => annotation.id === selectedId);
    rectangleHandles.setAttribute('visibility', node?.type === 'rectangle' ? 'visible' : 'hidden');
    lineHandles.setAttribute('visibility', node?.type === 'line' ? 'visible' : 'hidden');
    if (!document || !node) {
      outline.setAttribute('visibility', 'hidden');
      return;
    }
    const plan = planImageTransform(document);
    const crop = plan.sourceRect;
    const sourceToCanvas = multiplyMatrices(outputToCanvas, plan.sourceToOutput);
    // Clip selection feedback to the same image footprint as annotation paint.
    clip.setAttribute('points', [
      { x: crop.x, y: crop.y }, { x: crop.x + crop.width, y: crop.y },
      { x: crop.x + crop.width, y: crop.y + crop.height }, { x: crop.x, y: crop.y + crop.height },
    ].map((point) => {
      const mapped = transformPoint(point, sourceToCanvas);
      return `${mapped.x},${mapped.y}`;
    }).join(' '));
    const matrix = multiplyMatrices(outputToCanvas, node.transform);
    outline.setAttribute('transform', `matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
    const bounds = svg.getBoundingClientRect();
    const visible = bounds.width > 0 && bounds.height > 0;
    // Local length spanning `outlineGap` CSS pixels along a local direction.
    const gap = (x: number, y: number): number => {
      const length = visible ? Math.hypot(
        (matrix.a * x + matrix.c * y) * bounds.width / size.width,
        (matrix.b * x + matrix.d * y) * bounds.height / size.height,
      ) : 0;
      return length > 0 ? outlineGap / length : 0;
    };
    // Shape outlines sit outside the painted stroke so style edits stay visible.
    // Rectangle handles follow that outline; resizing uses pointer displacement.
    let path: string;
    let handlePoints: Record<string, Point> = {};
    if (node.type === 'line') {
      const dx = node.end.x - node.start.x, dy = node.end.y - node.start.y;
      const length = Math.hypot(dx, dy);
      const ux = length > 0 ? dx / length : 1, uy = length > 0 ? dy / length : 0;
      const along = gap(ux, uy), across = node.stroke.width / 2 + gap(-uy, ux);
      const corner = (point: Point, forward: number, side: number): string =>
        `${point.x + ux * forward - uy * side} ${point.y + uy * forward + ux * side}`;
      path = `M ${corner(node.start, -along, across)} L ${corner(node.end, along, across)} ` +
        `L ${corner(node.end, along, -across)} L ${corner(node.start, -along, -across)} Z`;
      handlePoints = { start: node.start, end: node.end };
    } else {
      let box: Rect;
      if (node.type === 'rectangle') {
        const half = node.stroke ? node.stroke.width / 2 : 0;
        const x = half + gap(1, 0), y = half + gap(0, 1);
        box = { x: node.rect.x - x, y: node.rect.y - y, width: node.rect.width + x * 2, height: node.rect.height + y * 2 };
        const right = box.x + box.width, bottom = box.y + box.height;
        handlePoints = { nw: { x: box.x, y: box.y }, ne: { x: right, y: box.y }, se: { x: right, y: bottom }, sw: { x: box.x, y: bottom } };
      } else if (node.type === 'path') {
        const raw = pathBounds(node.points, node.stroke.width / 2);
        const gx = gap(1, 0), gy = gap(0, 1);
        box = { x: raw.x - gx, y: raw.y - gy, width: raw.width + gx * 2, height: raw.height + gy * 2 };
      } else {
        const text = measureAnnotationText(node.text, node.fontSize);
        box = { ...text, x: text.x + node.position.x, y: text.y + node.position.y };
      }
      path = `M ${box.x} ${box.y} h ${box.width} v ${box.height} h ${-box.width} Z`;
    }
    for (const element of paths) element.setAttribute('d', path);
    if (node.type === 'rectangle' || node.type === 'line') {
      const handles = node.type === 'rectangle' ? rectangleHandles : lineHandles;
      if (!visible) {
        handles.setAttribute('visibility', 'hidden');
        return;
      }
      const radiusX = size.width / bounds.width;
      const radiusY = size.height / bounds.height;
      for (const handle of handles.querySelectorAll<SVGGElement>('g')) {
        const point = handlePoints[handle.dataset.resizeCorner ?? handle.dataset.lineEndpoint ?? '']!;
        const position = transformPoint(point, matrix);
        handle.setAttribute('transform', `translate(${position.x} ${position.y})`);
        for (const [index, ellipse] of Array.from(handle.querySelectorAll('ellipse')).entries()) {
          ellipse.setAttribute('rx', String(radiusX * (index === 0 ? 11 : 5)));
          ellipse.setAttribute('ry', String(radiusY * (index === 0 ? 11 : 5)));
        }
      }
    }
    outline.setAttribute('visibility', 'visible');
  };
}
