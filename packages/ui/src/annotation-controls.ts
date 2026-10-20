import type {
  Annotation, AnnotationColor, LineAnnotation, RectangleAnnotation, TextAnnotation,
} from '@image-editor/core';
import { measureAnnotationText } from '@image-editor/browser';
import type { EditorController } from '@image-editor/browser';

export const defaultShapeColor: AnnotationColor = { r: 29, g: 224, b: 188, a: 1 };
export const defaultShapeFill: AnnotationColor = { ...defaultShapeColor, a: 0.18 };

function toHex(color: AnnotationColor): string {
  const channels = [color.r, color.g, color.b].map(channel => channel.toString(16).padStart(2, '0'));
  return '#' + channels.join('');
}

function fromHex(hex: string, alpha: number): AnnotationColor {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
    a: alpha,
  };
}

/** One transaction owner for the selected annotation's text and paint controls. */
export function bindAnnotationControls(
  panel: HTMLElement,
  editor: EditorController,
  onError: (error: unknown) => void,
) {
  const textControls = panel.querySelector<HTMLFieldSetElement>('[data-text-controls]')!;
  const shapeControls = panel.querySelector<HTMLFieldSetElement>('[data-shape-controls]')!;
  const fillControls = panel.querySelector<HTMLElement>('[data-rectangle-fill-controls]')!;
  const contentInput = panel.querySelector<HTMLInputElement>('[data-text-content]')!;
  const sizeInput = panel.querySelector<HTMLInputElement>('[data-text-size]')!;
  const colorInput = panel.querySelector<HTMLInputElement>('[data-text-color]')!;
  const strokeWidthInput = panel.querySelector<HTMLInputElement>('[data-stroke-width]')!;
  const strokeColorInput = panel.querySelector<HTMLInputElement>('[data-stroke-color]')!;
  const fillColorInput = panel.querySelector<HTMLInputElement>('[data-fill-color]')!;
  const noFillInput = panel.querySelector<HTMLInputElement>('[data-no-fill]')!;
  const fields = [contentInput, sizeInput, colorInput, strokeWidthInput, strokeColorInput, fillColorInput, noFillInput];
  const events = new AbortController();
  // Inactive fill settings are UI state; the document stores no fill as null.
  const rememberedFills = new Map<string, AnnotationColor>();
  let editingField: HTMLInputElement | null = null;

  function getSelectedAnnotation(): Annotation | null {
    const state = editor.state;
    const annotation = state.document.annotations.find(node => node.id === state.selectedAnnotationId);
    return annotation ?? null;
  }

  function syncControls(): void {
    const ids = new Set(editor.state.document.annotations.map(annotation => annotation.id));
    for (const id of rememberedFills.keys()) {
      if (!ids.has(id)) rememberedFills.delete(id);
    }

    const annotation = getSelectedAnnotation();
    const busy = editor.state.isTransactionActive && editingField === null;
    textControls.hidden = annotation?.type !== 'text';
    shapeControls.hidden = annotation === null || annotation.type === 'text';
    textControls.disabled = shapeControls.disabled = annotation === null || busy;
    if (!annotation) return;

    if (annotation.type !== 'text') {
      syncShapeControls(annotation);
      return;
    }

    // Preserve the active field's caret, native undo stack, and invalid drafts.
    if (editingField !== contentInput && contentInput.value !== annotation.text) {
      contentInput.value = annotation.text;
    }
    if (editingField !== sizeInput) {
      sizeInput.value = String(annotation.fontSize);
    }
    if (editingField !== colorInput) {
      colorInput.value = toHex(annotation.fill);
    }
  }

  function syncShapeControls(annotation: RectangleAnnotation | LineAnnotation): void {
    shapeControls.dataset.kind = annotation.type;
    if (editingField !== strokeWidthInput) {
      strokeWidthInput.value = annotation.stroke ? String(annotation.stroke.width) : '';
    }
    if (editingField !== strokeColorInput) {
      strokeColorInput.value = toHex(annotation.stroke?.color ?? defaultShapeColor);
    }
    fillControls.hidden = annotation.type !== 'rectangle';
    if (annotation.type !== 'rectangle') return;

    if (annotation.fill !== null) rememberedFills.set(annotation.id, annotation.fill);
    const fill = annotation.fill ?? rememberedFills.get(annotation.id) ?? defaultShapeFill;
    if (editingField !== fillColorInput) fillColorInput.value = toHex(fill);
    if (editingField !== noFillInput) noFillInput.checked = annotation.fill === null;
    fillColorInput.disabled = annotation.fill === null;
    // A fill-only rectangle needs a stroke before its fill can be removed.
    noFillInput.disabled = annotation.stroke === null;
  }

  function finishEdit(commit: boolean): void {
    if (!editingField) return;

    let validationError: string | null = null;
    if (commit && !editingField.validity.valid) {
      if (editingField.validity.customError) {
        validationError = editingField.validationMessage;
      } else if (editingField === strokeWidthInput) {
        validationError = 'Stroke width must be greater than zero.';
      } else {
        validationError = 'Text size must be at least 1 pixel.';
      }
    }
    editingField.setCustomValidity('');
    editingField = null;

    if (commit && validationError === null) {
      editor.commitTransaction();
    } else {
      editor.cancelTransaction();
    }
    syncControls();
    if (validationError !== null) throw new RangeError(validationError);
  }

  function readTextEdit(annotation: TextAnnotation, field: HTMLInputElement): TextAnnotation {
    if (field === contentInput) {
      return { ...annotation, text: contentInput.value };
    }
    if (field === sizeInput) {
      return { ...annotation, fontSize: sizeInput.valueAsNumber };
    }

    return { ...annotation, fill: fromHex(colorInput.value, annotation.fill.a) };
  }

  function readShapeEdit(annotation: RectangleAnnotation | LineAnnotation, field: HTMLInputElement): Annotation {
    if (field === strokeWidthInput || field === strokeColorInput) {
      const stroke = annotation.stroke ?? { color: defaultShapeColor, width: 1 };
      if (field === strokeWidthInput) {
        const width = strokeWidthInput.valueAsNumber;
        if (!Number.isFinite(width) || width <= 0) {
          throw new RangeError('Stroke width must be greater than zero.');
        }
        return { ...annotation, stroke: { ...stroke, width } };
      }
      return { ...annotation, stroke: { ...stroke, color: fromHex(strokeColorInput.value, stroke.color.a) } };
    }

    if (annotation.type !== 'rectangle') return annotation;
    if (field === noFillInput && noFillInput.checked) {
      return { ...annotation, fill: null };
    }
    const previousFill = annotation.fill ?? rememberedFills.get(annotation.id) ?? defaultShapeFill;
    return { ...annotation, fill: fromHex(fillColorInput.value, previousFill.a) };
  }

  function updateAnnotation(field: HTMLInputElement): void {
    if (field.matches(':disabled')) return;
    field.setCustomValidity('');
    const annotation = getSelectedAnnotation();
    if (!annotation || (editor.state.isTransactionActive && editingField === null)) return;

    if (editingField !== null && editingField !== field) {
      // Finishing the previous field publishes state and resets inactive inputs.
      const pendingValue = field.value;
      const pendingChecked = field.checked;
      finishEdit(true);
      field.value = pendingValue;
      field.checked = pendingChecked;
    }
    if (editingField === null) {
      // Own the edit before publication so synchronization keeps this field live.
      editingField = field;
      try {
        editor.beginTransaction();
      } catch (error) {
        editingField = null;
        syncControls();
        throw error;
      }
    }
    if (!field.validity.valid) return;

    try {
      const next = annotation.type === 'text' ? readTextEdit(annotation, field) : readShapeEdit(annotation, field);
      if (next.type === 'text') measureAnnotationText(next.text, next.fontSize);
      editor.updateAnnotation(next);
    } catch (error) {
      field.setCustomValidity(error instanceof Error ? error.message : 'Annotation cannot be updated.');
      throw error;
    }
  }

  function runSafely(action: () => void): void {
    try {
      action();
    } catch (error) {
      onError(error);
    }
  }

  const listen = { signal: events.signal };
  for (const field of fields) {
    field.addEventListener('input', () => runSafely(() => updateAnnotation(field)), listen);
    field.addEventListener('change', () => runSafely(() => finishEdit(true)), listen);
    field.addEventListener('blur', () => runSafely(() => finishEdit(true)), listen);
    field.addEventListener('keydown', event => {
      if (event.isComposing || event.defaultPrevented || editingField === null) return;
      if (event.key === 'Escape' || event.key === 'Enter') {
        event.preventDefault();
        runSafely(() => finishEdit(event.key === 'Enter'));
      }
    }, listen);
  }

  const unsubscribe = editor.subscribe(syncControls);
  syncControls();
  return {
    get isEditing(): boolean { return editingField !== null; },
    finish: finishEdit,
    dispose(): void {
      events.abort();
      unsubscribe();
      finishEdit(false);
      rememberedFills.clear();
    },
  };
}
