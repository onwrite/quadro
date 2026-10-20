import type { TextAnnotation } from '@image-editor/core';
import { measureAnnotationText } from '@image-editor/browser';
import type { EditorController } from '@image-editor/browser';

/** Live text edits share the controller's transaction and undo semantics. */
export function bindTextControls(
  fieldset: HTMLFieldSetElement,
  editor: EditorController,
  onError: (error: unknown) => void,
) {
  const contentInput = fieldset.querySelector<HTMLInputElement>('[data-text-content]')!;
  const sizeInput = fieldset.querySelector<HTMLInputElement>('[data-text-size]')!;
  const colorInput = fieldset.querySelector<HTMLInputElement>('[data-text-color]')!;
  const fields = [contentInput, sizeInput, colorInput];
  const events = new AbortController();
  let editingField: HTMLInputElement | null = null;

  function getSelectedText(): TextAnnotation | null {
    const state = editor.state;
    const annotation = state.document.annotations.find(node => node.id === state.selectedAnnotationId);
    return annotation?.type === 'text' ? annotation : null;
  }

  function syncControls(): void {
    const annotation = getSelectedText();
    fieldset.hidden = annotation === null;
    fieldset.disabled = annotation === null || (editor.state.isTransactionActive && editingField === null);
    if (!annotation) return;

    // Preserve the active field's caret, native undo stack, and invalid drafts.
    if (editingField !== contentInput && contentInput.value !== annotation.text) {
      contentInput.value = annotation.text;
    }
    if (editingField !== sizeInput) {
      sizeInput.value = String(annotation.fontSize);
    }
    if (editingField !== colorInput) {
      const { r, g, b } = annotation.fill;
      const channels = [r, g, b].map(channel => channel.toString(16).padStart(2, '0'));
      colorInput.value = '#' + channels.join('');
    }
  }

  function finishEdit(commit: boolean): void {
    if (!editingField) return;

    let validationError: string | null = null;
    if (commit && !editingField.validity.valid) {
      validationError = editingField.validity.customError
        ? editingField.validationMessage
        : 'Text size must be at least 1 pixel.';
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

    const hex = colorInput.value;
    return {
      ...annotation,
      fill: {
        r: parseInt(hex.slice(1, 3), 16),
        g: parseInt(hex.slice(3, 5), 16),
        b: parseInt(hex.slice(5, 7), 16),
        a: annotation.fill.a,
      },
    };
  }

  function updateText(field: HTMLInputElement): void {
    field.setCustomValidity('');
    const annotation = getSelectedText();
    if (!annotation || (editor.state.isTransactionActive && editingField === null)) return;

    if (editingField !== null && editingField !== field) {
      // Finishing the previous field publishes state and resets inactive inputs.
      const pendingValue = field.value;
      finishEdit(true);
      field.value = pendingValue;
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

    const next = readTextEdit(annotation, field);
    try {
      measureAnnotationText(next.text, next.fontSize);
    } catch (error) {
      field.setCustomValidity(error instanceof Error ? error.message : 'Text cannot be drawn.');
      throw error;
    }
    editor.updateAnnotation(next);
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
    field.addEventListener('input', () => runSafely(() => updateText(field)), listen);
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
    },
  };
}
