import type {
  Annotation, AnnotationColor, LineAnnotation, PathAnnotation, RectangleAnnotation, TextAnnotation,
} from '@onwrite/quadro-core';
import { planImageTransform } from '@onwrite/quadro-core';
import { measureAnnotationText } from '@onwrite/quadro-browser';
import type { EditorController } from '@onwrite/quadro-browser';
import { bindColorPicker } from './color-picker.js';
import type { DrawingStyle, DrawingTool } from './drawing.js';
import { resolveLabels } from './labels.js';
import type { ImageEditorLabels } from './labels.js';
import { handleKey, keyHandled } from './keys.js';

export const defaultShapeColor: AnnotationColor = { r: 29, g: 224, b: 188, a: 1 };
export const defaultMarkerColor: AnnotationColor = { r: 147, g: 120, b: 255, a: 1 };
export const defaultShapeFill: AnnotationColor = { ...defaultShapeColor, a: 0.18 };
const strokeWidthFactors = [.25, .5, .75, 1, 1.5, 2, 3];

export type ShapeStyleChange =
  | { property: 'width'; value: { factor: number } | { pixels: number } }
  | { property: 'strokeColor' | 'fillColor'; value: Pick<AnnotationColor, 'r' | 'g' | 'b'> }
  | { property: 'strokeAlpha' | 'fillAlpha'; value: number }
  | { property: 'fillEnabled'; value: boolean };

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

/** One transaction owner for the selected annotation's text and paint controls, plus pre-draw styling when a tool is armed. */
export function bindAnnotationControls(
  panel: HTMLElement,
  editor: EditorController,
  onError: (error: unknown) => void,
  onStyleChange: (tool: DrawingTool, change: ShapeStyleChange) => void = () => {},
  getArmedTool: () => { tool: DrawingTool; style: Readonly<DrawingStyle> } | null = () => null,
  t: Pick<ImageEditorLabels, 'strokeWidthInvalid' | 'hexInvalid' | 'textSizeInvalid' | 'genericError'> = resolveLabels(undefined),
) {
  const textControls = panel.querySelector<HTMLFieldSetElement>('[data-text-controls]')!;
  const shapeControls = panel.querySelector<HTMLFieldSetElement>('[data-shape-controls]')!;
  const fillControls = panel.querySelector<HTMLElement>('[data-rectangle-fill-controls]')!;
  const contentInput = panel.querySelector<HTMLInputElement>('[data-text-content]')!;
  const sizeInput = panel.querySelector<HTMLInputElement>('[data-text-size]')!;
  const colorInput = panel.querySelector<HTMLInputElement>('[data-text-color]')!;
  const textAlphaInput = panel.querySelector<HTMLInputElement>('[data-text-alpha]')!;
  const strokeWidthInput = panel.querySelector<HTMLInputElement>('[data-stroke-width]')!;
  const strokePreset = panel.querySelector<HTMLSelectElement>('[data-stroke-preset]')!;
  const strokePresetLabel = panel.querySelector<HTMLElement>('[data-stroke-preset-label]')!;
  const customWidthControl = panel.querySelector<HTMLElement>('[data-custom-width]')!;
  const strokeColorInput = panel.querySelector<HTMLInputElement>('[data-stroke-color]')!;
  const strokeAlphaInput = panel.querySelector<HTMLInputElement>('[data-stroke-alpha]')!;
  const fillColorInput = panel.querySelector<HTMLInputElement>('[data-fill-color]')!;
  const fillAlphaInput = panel.querySelector<HTMLInputElement>('[data-fill-alpha]')!;
  const noFillInput = panel.querySelector<HTMLInputElement>('[data-no-fill]')!;
  const fields = [contentInput, sizeInput, colorInput, textAlphaInput, strokeWidthInput, strokeColorInput, strokeAlphaInput, fillColorInput, fillAlphaInput, noFillInput];
  const events = new AbortController();
  // Inactive fill settings are UI state; the document stores no fill as null.
  const rememberedFills = new Map<string, AnnotationColor>();
  let lastFill = defaultShapeFill;
  let editingField: HTMLInputElement | null = null;
  let customWidth = false;
  let selectedId: string | null = null;
  let lastArmedTool: DrawingTool | null = null;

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
    const armed = annotation === null ? getArmedTool() : null;
    if (selectedId !== annotation?.id || (annotation === null && lastArmedTool !== (armed?.tool ?? null))) {
      customWidth = false;
      selectedId = annotation?.id ?? null;
      lastArmedTool = armed?.tool ?? null;
      for (const picker of colorPickers) picker.close();
    }
    const busy = editor.state.isTransactionActive && editingField === null;
    textControls.hidden = annotation?.type !== 'text';
    shapeControls.hidden = annotation !== null ? annotation.type === 'text' : armed === null;
    textControls.disabled = annotation === null || busy;
    shapeControls.disabled = (annotation === null && armed === null) || busy;
    if (!annotation) {
      if (armed) syncArmedStyle(armed.tool, armed.style);
      syncPickers();
      return;
    }

    if (annotation.type !== 'text') {
      syncShapeControls(annotation);
      syncPickers();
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
    if (editingField !== textAlphaInput) textAlphaInput.value = String(annotation.fill.a * 100);
    syncPickers();
  }

  function syncPickers(): void {
    for (const picker of colorPickers) picker.sync();
  }

  function syncWidthPreset(base: number, currentValue: number): void {
    let matchingPreset = 'custom';
    for (const [index, factor] of strokeWidthFactors.entries()) {
      const option = strokePreset.options[index]!;
      option.value = String(Number((base * factor).toPrecision(10)));
      if (Math.abs(Number(option.value) - currentValue) <= base * 1e-8) matchingPreset = option.value;
    }
    strokePreset.value = customWidth ? 'custom' : matchingPreset;
    strokePresetLabel.textContent = strokePreset.selectedOptions[0]?.textContent ?? '';
    customWidthControl.hidden = strokePreset.value !== 'custom';
  }

  function syncArmedStyle(tool: DrawingTool, style: Readonly<DrawingStyle>): void {
    shapeControls.dataset.kind = tool;
    const { width, height } = planImageTransform(editor.state.document).outputSize;
    const base = Math.max(1, Math.min(width, height) * .008);
    const pixels = 'factor' in style.width ? Number((base * style.width.factor).toPrecision(10)) : style.width.pixels;
    if (editingField !== strokeWidthInput) strokeWidthInput.value = String(pixels);
    syncWidthPreset(base, Number(strokeWidthInput.value));
    if (editingField !== strokeColorInput) strokeColorInput.value = toHex(style.stroke);
    if (editingField !== strokeAlphaInput) strokeAlphaInput.value = String(style.stroke.a * 100);
    fillControls.hidden = tool !== 'rectangle';
    if (tool !== 'rectangle') return;
    if (editingField !== fillColorInput) fillColorInput.value = toHex(style.fill);
    if (editingField !== fillAlphaInput) fillAlphaInput.value = String(style.fill.a * 100);
    if (editingField !== noFillInput) noFillInput.checked = !style.fillEnabled;
    fillColorInput.disabled = !style.fillEnabled;
    fillAlphaInput.disabled = !style.fillEnabled;
    noFillInput.disabled = false;
  }

  function syncShapeControls(annotation: RectangleAnnotation | LineAnnotation | PathAnnotation): void {
    shapeControls.dataset.kind = annotation.type;
    if (editingField !== strokeWidthInput) {
      strokeWidthInput.value = annotation.stroke ? String(annotation.stroke.width) : '';
    }
    const { width, height } = planImageTransform(editor.state.document).outputSize;
    const { a, b, c, d } = annotation.transform;
    // Keep presets proportional to the image, including scaled annotations.
    const scale = Math.sqrt(Math.hypot(a, b)) * Math.sqrt(Math.hypot(c, d));
    const base = Math.max(1, Math.min(width, height) * .008) / scale;
    syncWidthPreset(base, Number(strokeWidthInput.value));
    if (editingField !== strokeColorInput) {
      strokeColorInput.value = toHex(annotation.stroke?.color ?? defaultShapeColor);
    }
    if (editingField !== strokeAlphaInput) strokeAlphaInput.value = String((annotation.stroke?.color.a ?? 1) * 100);
    fillControls.hidden = annotation.type !== 'rectangle';
    if (annotation.type !== 'rectangle') return;

    if (annotation.fill !== null) rememberedFills.set(annotation.id, annotation.fill);
    const fill = annotation.fill ?? rememberedFills.get(annotation.id) ?? lastFill;
    if (editingField !== fillColorInput) fillColorInput.value = toHex(fill);
    if (editingField !== fillAlphaInput) fillAlphaInput.value = String(fill.a * 100);
    if (editingField !== noFillInput) noFillInput.checked = annotation.fill === null;
    fillColorInput.disabled = annotation.fill === null;
    fillAlphaInput.disabled = annotation.fill === null;
    // A fill-only rectangle needs a stroke before its fill can be removed.
    noFillInput.disabled = annotation.stroke === null;
  }

  function finishEdit(commit: boolean): void {
    if (!editingField) return;
    const field = editingField;

    let validationError: string | null = null;
    if (commit && !editingField.validity.valid) {
      if (editingField.validity.customError) {
        validationError = editingField.validationMessage;
      } else if (editingField === strokeWidthInput) {
        validationError = t.strokeWidthInvalid;
      } else if ([colorInput, strokeColorInput, fillColorInput].includes(editingField)) {
        validationError = t.hexInvalid;
      } else {
        validationError = t.textSizeInvalid;
      }
    }
    editingField.setCustomValidity('');
    editingField = null;

    if (commit && validationError === null) {
      editor.commitTransaction();
      rememberStyle(field);
    } else {
      editor.cancelTransaction();
    }
    syncControls();
    if (validationError !== null) throw new RangeError(validationError);
  }

  function rememberStyle(field: HTMLInputElement): void {
    const annotation = getSelectedAnnotation();
    if (!annotation || annotation.type === 'text') return;
    if (field === strokeWidthInput && annotation.stroke) {
      const factor = strokeWidthFactors[strokePreset.selectedIndex];
      const { a, b, c, d } = annotation.transform;
      const scale = Math.sqrt(Math.hypot(a, b)) * Math.sqrt(Math.hypot(c, d));
      onStyleChange(annotation.type, { property: 'width', value: factor !== undefined && !customWidth
        ? { factor } : { pixels: annotation.stroke.width * scale } });
    } else if (field === strokeColorInput && annotation.stroke) {
      const { r, g, b } = annotation.stroke.color;
      onStyleChange(annotation.type, { property: 'strokeColor', value: { r, g, b } });
    } else if (field === strokeAlphaInput && annotation.stroke) {
      onStyleChange(annotation.type, { property: 'strokeAlpha', value: annotation.stroke.color.a });
    } else if (annotation.type === 'rectangle') {
      if (field === fillColorInput && annotation.fill) {
        const { r, g, b } = annotation.fill;
        lastFill = { ...lastFill, r, g, b };
        onStyleChange('rectangle', { property: 'fillColor', value: { r, g, b } });
      } else if (field === fillAlphaInput && annotation.fill) {
        lastFill = { ...lastFill, a: annotation.fill.a };
        onStyleChange('rectangle', { property: 'fillAlpha', value: annotation.fill.a });
      } else if (field === noFillInput) {
        onStyleChange('rectangle', { property: 'fillEnabled', value: annotation.fill !== null });
      }
    }
  }

  function applyArmedEdit(tool: DrawingTool, field: HTMLInputElement): void {
    if (!field.validity.valid) return;
    if (field === strokeWidthInput) {
      const width = strokeWidthInput.valueAsNumber;
      if (!Number.isFinite(width) || width <= 0) return;
      const factor = strokeWidthFactors[strokePreset.selectedIndex];
      onStyleChange(tool, { property: 'width', value: factor !== undefined && !customWidth ? { factor } : { pixels: width } });
    } else if (field === strokeColorInput) {
      const { r, g, b } = fromHex(strokeColorInput.value, 1);
      onStyleChange(tool, { property: 'strokeColor', value: { r, g, b } });
    } else if (field === strokeAlphaInput) {
      onStyleChange(tool, { property: 'strokeAlpha', value: strokeAlphaInput.valueAsNumber / 100 });
    } else if (tool === 'rectangle') {
      if (field === fillColorInput) {
        const { r, g, b } = fromHex(fillColorInput.value, 1);
        lastFill = { ...lastFill, r, g, b };
        onStyleChange('rectangle', { property: 'fillColor', value: { r, g, b } });
      } else if (field === fillAlphaInput) {
        const alpha = fillAlphaInput.valueAsNumber / 100;
        lastFill = { ...lastFill, a: alpha };
        onStyleChange('rectangle', { property: 'fillAlpha', value: alpha });
      } else if (field === noFillInput) {
        onStyleChange('rectangle', { property: 'fillEnabled', value: !noFillInput.checked });
      }
    }
    syncControls();
  }

  function readTextEdit(annotation: TextAnnotation, field: HTMLInputElement): TextAnnotation {
    if (field === contentInput) {
      return { ...annotation, text: contentInput.value };
    }
    if (field === sizeInput) {
      return { ...annotation, fontSize: sizeInput.valueAsNumber };
    }

    return { ...annotation, fill: field === textAlphaInput
      ? { ...annotation.fill, a: textAlphaInput.valueAsNumber / 100 }
      : fromHex(colorInput.value, annotation.fill.a) };
  }

  function readShapeEdit(annotation: RectangleAnnotation | LineAnnotation | PathAnnotation, field: HTMLInputElement): Annotation {
    if (field === strokeWidthInput || field === strokeColorInput || field === strokeAlphaInput) {
      const stroke = annotation.stroke ?? { color: defaultShapeColor, width: 1 };
      if (field === strokeWidthInput) {
        const width = strokeWidthInput.valueAsNumber;
        if (!Number.isFinite(width) || width <= 0) {
          throw new RangeError(t.strokeWidthInvalid);
        }
        return { ...annotation, stroke: { ...stroke, width } };
      }
      return { ...annotation, stroke: { ...stroke, color: field === strokeAlphaInput
        ? { ...stroke.color, a: strokeAlphaInput.valueAsNumber / 100 }
        : fromHex(strokeColorInput.value, stroke.color.a) } };
    }

    if (annotation.type !== 'rectangle') return annotation;
    if (field === noFillInput && noFillInput.checked) {
      return { ...annotation, fill: null };
    }
    const previousFill = annotation.fill ?? rememberedFills.get(annotation.id) ?? lastFill;
    return { ...annotation, fill: field === fillAlphaInput
      ? { ...previousFill, a: fillAlphaInput.valueAsNumber / 100 }
      : fromHex(fillColorInput.value, previousFill.a) };
  }

  function updateAnnotation(field: HTMLInputElement): void {
    if (field.matches(':disabled')) return;
    field.setCustomValidity('');
    const annotation = getSelectedAnnotation();
    if (!annotation) {
      const armed = getArmedTool();
      if (armed && !editor.state.isTransactionActive) applyArmedEdit(armed.tool, field);
      return;
    }
    if (editor.state.isTransactionActive && editingField === null) return;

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
      field.setCustomValidity(error instanceof Error ? error.message : t.genericError);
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
    field.addEventListener('change', () => { if (!colorPickers.some(picker => picker.isInteracting)) runSafely(() => finishEdit(true)); }, listen);
    field.addEventListener('blur', () => { if (!colorPickers.some(picker => picker.isInteracting)) runSafely(() => finishEdit(true)); }, listen);
    field.addEventListener('keydown', event => {
      if (event.isComposing || keyHandled(event) || editingField === null) return;
      if (event.key === 'Escape' || event.key === 'Enter') {
        handleKey(event);
        runSafely(() => finishEdit(event.key === 'Enter'));
      }
    }, listen);
  }

  strokePreset.addEventListener('change', () => runSafely(() => {
    customWidth = strokePreset.value === 'custom';
    strokePresetLabel.textContent = strokePreset.selectedOptions[0]?.textContent ?? '';
    customWidthControl.hidden = !customWidth;
    if (customWidth) { strokeWidthInput.focus({ preventScroll: true }); return; }
    strokeWidthInput.value = strokePreset.value;
    updateAnnotation(strokeWidthInput);
    finishEdit(true);
  }), listen);

  const colorPickers = [...panel.querySelectorAll<HTMLElement>('[data-color-picker]')]
    .map(control => bindColorPicker(control, commit => runSafely(() => finishEdit(commit))));

  const unsubscribe = editor.subscribe(syncControls);
  syncControls();
  return {
    get isEditing(): boolean { return editingField !== null; },
    sync: syncControls,
    setText(value: string): void {
      contentInput.value = value;
      updateAnnotation(contentInput);
    },
    finish: finishEdit,
    dispose(): void {
      events.abort();
      unsubscribe();
      for (const picker of colorPickers) picker.dispose();
      finishEdit(false);
      rememberedFills.clear();
    },
  };
}
