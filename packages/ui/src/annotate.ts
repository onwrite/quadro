import { identityMatrix, planImageTransform } from '@onwrite/quadro-core';
import type { Annotation } from '@onwrite/quadro-core';
import { measureAnnotationText } from '@onwrite/quadro-browser';
import type { EditorContext } from './context.js';
import { findElement, setText } from './elements.js';
import { format } from './labels.js';
import type { ImageEditorLabels } from './labels.js';
import { createSelectionOverlay, positionSelectionDelete } from './selection.js';
import type { Viewport } from './viewport.js';

const annotationLabels: Record<Annotation['type'], keyof ImageEditorLabels> = {
  rectangle: 'rectangle',
  line: 'line',
  path: 'drawing',
  text: 'text',
};

/** The Annotate panel's tools, and selecting, stepping through, and deleting annotations. The style fields
 * are in `annotation-controls.ts`. */
export function bindAnnotate(context: EditorContext, viewport: Viewport, showsSelection: () => boolean) {
  const { root, elements: { canvas, selection, remove }, t, listen, status, command, sync } = context;
  const updateSelection = createSelectionOverlay(selection);
  const marker = findElement<HTMLButtonElement>(root, '[data-marker]');
  const rectangle = findElement<HTMLButtonElement>(root, '[data-rectangle]');
  const line = findElement<HTMLButtonElement>(root, '[data-line]');
  const text = findElement<HTMLButtonElement>(root, '[data-text]');
  const selectedDescription = findElement(root, '[data-selected-description]');
  const annotationCount = findElement(root, '[data-count]');
  const sceneEmpty = findElement(root, '[data-scene-empty]');
  const annotationHint = findElement(root, '[data-annotation-hint]');
  let selectionFrame: number | null = null;

  function scheduleSelection(): void {
    if (context.disposed || selectionFrame !== null) return;
    selectionFrame = requestAnimationFrame(() => {
      selectionFrame = null;
      const state = context.session?.editor.state;
      const selected = showsSelection() ? state?.selectedAnnotationId ?? null : null;
      updateSelection(state?.document ?? null, selected, viewport.matrix, canvas);
      positionSelectionDelete(remove, state?.document ?? null, selected, viewport.matrix, canvas);
    });
  }

  function addText(): void {
    command(({ editor, drawing, inlineText }) => {
      drawing?.setTool(null);
      const { width, height } = planImageTransform(editor.state.document).outputSize;
      // Whole pixels keep the Size field readable.
      const fontSize = Math.max(1, Math.round(Math.min(width, height) * 0.12));
      const bounds = measureAnnotationText(t.newText, fontSize);
      const id = crypto.randomUUID();
      editor.addAnnotation({
        id, transform: identityMatrix(), opacity: 1,
        type: 'text', text: t.newText, fontSize,
        position: { x: (width - bounds.width) / 2 - bounds.x, y: (height - bounds.height) / 2 - bounds.y },
        fill: { r: 255, g: 255, b: 255, a: 1 },
      });
      editor.selectAnnotation(id);
      inlineText?.start();
      status(t.typeOnImage);
    });
  }

  function removeSelected(): void {
    const id = remove.dataset.annotationId;
    command(({ editor, drawing }) => {
      drawing?.setTool(null);
      if (id && id === editor.state.selectedAnnotationId) editor.removeAnnotation(id);
    });
    canvas.focus({ preventScroll: true });
  }

  for (const [button, tool] of [[marker, 'path'], [rectangle, 'rectangle'], [line, 'line']] as const) {
    button.addEventListener('click', () => {
      const selected = context.session?.drawing?.tool ?? null;
      command(({ drawing, annotationControls }) => {
        context.tool = 'annotate';
        drawing?.setTool(selected === tool ? null : tool);
        sync();
        annotationControls?.sync();
      });
    }, listen);
  }
  text.addEventListener('click', addText, listen);
  remove.addEventListener('click', removeSelected, listen);
  const annotationKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (context.session?.editor.state.selectedAnnotationId) { event.preventDefault(); removeSelected(); }
    } else if (event.target === canvas && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      command(({ editor, drawing }) => {
        drawing?.setTool(null);
        const { annotations } = editor.state.document;
        if (!annotations.length) return;
        const current = annotations.findIndex(node => node.id === editor.state.selectedAnnotationId);
        let index = current;
        if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = annotations.length - 1;
        else if (event.key === 'ArrowRight') index = current + 1;
        else index = current < 0 ? annotations.length - 1 : current - 1;
        editor.selectAnnotation(annotations[(index + annotations.length) % annotations.length]!.id);
      });
    }
  };
  canvas.addEventListener('keydown', annotationKey, listen);
  remove.addEventListener('keydown', annotationKey, listen);

  return {
    scheduleSelection,
    sync(busy: boolean): void {
      const state = context.session?.editor.state;
      marker.disabled = rectangle.disabled = line.disabled = text.disabled = state === undefined || busy;
      const drawingTool = context.session?.drawing?.tool ?? null;
      marker.setAttribute('aria-pressed', String(drawingTool === 'path'));
      line.setAttribute('aria-pressed', String(drawingTool === 'line'));
      rectangle.setAttribute('aria-pressed', String(drawingTool === 'rectangle'));
      setText(annotationHint, drawingTool
        ? drawingTool === 'path' ? t.markerHint : drawingTool === 'line' ? t.linesHint : t.rectanglesHint
        : t.annotateHint);
      const visible = showsSelection();
      selection.toggleAttribute('hidden', !visible);
      remove.disabled = !state?.selectedAnnotationId || busy;
      // Hide a previous object's action until the next frame positions the new one.
      const selectedId = state?.selectedAnnotationId ?? '';
      if (remove.dataset.annotationId !== selectedId || remove.disabled || !visible) remove.hidden = true;
      remove.dataset.annotationId = selectedId;
      const nodes = state?.document.annotations ?? [];
      const selectedIndex = nodes.findIndex(node => node.id === selectedId);
      const selected = nodes[selectedIndex];
      setText(selectedDescription, selected
        ? format(t.objectSelected, { type: t[annotationLabels[selected.type]], index: selectedIndex + 1 }) : t.noObjectSelected);
      setText(annotationCount, String(nodes.length));
      // Show one annotation hint: getting started, drawing, or editing.
      sceneEmpty.hidden = nodes.length > 0 || drawingTool !== null;
      annotationHint.hidden = nodes.length === 0 && drawingTool === null;
      scheduleSelection();
    },
    dispose(): void {
      if (selectionFrame !== null) cancelAnimationFrame(selectionFrame);
    },
  };
}
