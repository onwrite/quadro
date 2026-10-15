import { multiplyMatrices, planImageTransform, transformPoint } from '@image-editor/core';
import type { AffineMatrix, ImageDocument, Size } from '@image-editor/core';

/** Demo-only selection feedback. Geometry stays in the SDK's canvas bitmap space. */
export function createSelectionOverlay(svg: SVGSVGElement) {
  const clipId = `selection-${crypto.randomUUID()}`;
  svg.innerHTML = `<defs><clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><polygon /></clipPath></defs>
    <g clip-path="url(#${clipId})"><g data-outline visibility="hidden" fill="none">
      <path stroke="white" stroke-width="4" vector-effect="non-scaling-stroke" />
      <path stroke="#345ee8" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
    </g></g>`;
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('pointer-events', 'none');
  const clip = svg.querySelector('polygon')!;
  const outline = svg.querySelector<SVGGElement>('[data-outline]')!;
  const paths = outline.querySelectorAll('path');

  return (document: ImageDocument | null, selectedId: string | null, outputToCanvas: AffineMatrix, size: Size): void => {
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    const node = document?.annotations.find((annotation) => annotation.id === selectedId);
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
    const path = node.type === 'rectangle'
      ? `M ${node.rect.x} ${node.rect.y} h ${node.rect.width} v ${node.rect.height} h ${-node.rect.width} Z`
      : `M ${node.start.x} ${node.start.y} L ${node.end.x} ${node.end.y}`;
    for (const element of paths) element.setAttribute('d', path);
    outline.setAttribute('visibility', 'visible');
  };
}
