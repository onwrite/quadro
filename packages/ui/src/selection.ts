import { multiplyMatrices, planImageTransform, transformPoint, transformRect } from '@onwrite/quadro-core';
import type { AffineMatrix, ImageDocument, Rect, Size } from '@onwrite/quadro-core';
import { measureAnnotationText } from '@onwrite/quadro-browser';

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
      <path stroke="#345ee8" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
    </g><g data-resize-handles visibility="hidden">${['nw', 'ne', 'se', 'sw'].map((corner) => `
      <g data-resize-corner="${corner}">
        <ellipse fill="transparent" stroke-width="0" pointer-events="visible" />
        <ellipse fill="white" stroke="#345ee8" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none" />
      </g>`).join('')}
    </g><g data-line-handles visibility="hidden">${['start', 'end'].map((endpoint) => `
      <g data-line-endpoint="${endpoint}">
        <ellipse fill="transparent" stroke-width="0" pointer-events="visible" />
        <ellipse fill="white" stroke="#345ee8" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none" />
      </g>`).join('')}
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
    let path: string;
    if (node.type === 'line') {
      path = `M ${node.start.x} ${node.start.y} L ${node.end.x} ${node.end.y}`;
    } else {
      const bounds = node.type === 'rectangle' ? node.rect : measureAnnotationText(node.text, node.fontSize);
      const x = bounds.x + (node.type === 'text' ? node.position.x : 0);
      const y = bounds.y + (node.type === 'text' ? node.position.y : 0);
      path = `M ${x} ${y} h ${bounds.width} v ${bounds.height} h ${-bounds.width} Z`;
    }
    for (const element of paths) element.setAttribute('d', path);
    if (node.type === 'rectangle' || node.type === 'line') {
      const handles = node.type === 'rectangle' ? rectangleHandles : lineHandles;
      const bounds = svg.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) {
        handles.setAttribute('visibility', 'hidden');
        return;
      }
      const radiusX = size.width / bounds.width;
      const radiusY = size.height / bounds.height;
      for (const handle of handles.querySelectorAll<SVGGElement>('g')) {
        const corner = handle.getAttribute('data-resize-corner') ?? '';
        const point = node.type === 'rectangle' ? {
          x: node.rect.x + (corner.endsWith('e') ? node.rect.width : 0),
          y: node.rect.y + (corner.startsWith('s') ? node.rect.height : 0),
        } : node[handle.getAttribute('data-line-endpoint') === 'start' ? 'start' : 'end'];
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
