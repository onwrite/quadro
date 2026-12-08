import { afterEach, describe, expect, it } from 'vitest';
import { createImageDocument, identityMatrix } from '@onwrite/quadro-core';
import { createEditorController } from '@onwrite/quadro-browser';
import { bindAnnotationControls } from '../src/annotation-controls.js';
import { view } from '../src/view.js';
import { resolveLabels } from '../src/labels.js';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanup.splice(0).reverse()) dispose(); });

describe('annotation paint controls', () => {
  it('preserves existing alpha and protects fill-only rectangles until a stroke is added', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 30;
    const bitmap = await createImageBitmap(canvas);
    const documentState = createImageDocument({ id: 'paint', width: 40, height: 30 }, {}, [
      { type: 'rectangle', id: 'rectangle', transform: identityMatrix(), opacity: 0.7,
        rect: { x: 5, y: 5, width: 20, height: 10 }, fill: { r: 10, g: 20, b: 30, a: 0.4 }, stroke: null },
      { type: 'line', id: 'line', transform: identityMatrix(), opacity: 0.8,
        start: { x: 5, y: 5 }, end: { x: 25, y: 15 }, stroke: { width: 1.5, color: { r: 30, g: 40, b: 50, a: 0.6 } } },
    ]);
    const editor = createEditorController(documentState, bitmap);
    const container = document.createElement('div');
    container.innerHTML = view(resolveLabels(undefined), []);
    document.body.append(container);
    const errors: unknown[] = [];
    const binding = bindAnnotationControls(container, editor, error => errors.push(error));
    cleanup.push(() => {
      binding.dispose();
      editor.dispose();
      bitmap.close();
      container.remove();
    });
    function input(selector: string): HTMLInputElement {
      return container.querySelector<HTMLInputElement>(selector)!;
    }
    function change(selector: string, value: string): void {
      const field = input(selector);
      field.value = value;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new Event('change'));
    }

    editor.selectAnnotation('rectangle');
    const noFill = input('[data-no-fill]');
    expect(noFill.disabled).toBe(true);
    const original = editor.state.document;
    noFill.click();
    expect(editor.state.document).toBe(original);
    change('[data-fill-color]', '#ff0000');
    expect(editor.state.document.annotations[0]).toMatchObject({ opacity: 0.7, stroke: null,
      fill: { r: 255, g: 0, b: 0, a: 0.4 } });
    change('[data-stroke-color]', '#0000ff');
    expect(noFill.disabled).toBe(false);
    input('[data-fill-color]').closest('[data-color-picker]')!.querySelector<HTMLButtonElement>('[data-color-trigger]')!.click();
    noFill.click();
    expect(editor.state.document.annotations[0]).toMatchObject({ fill: null,
      stroke: { width: 1, color: { r: 0, g: 0, b: 255, a: 1 } } });

    editor.selectAnnotation('line');
    change('[data-stroke-color]', '#aabbcc');
    change('[data-stroke-width]', '2.5');
    expect(editor.state.document.annotations[1]).toMatchObject({ opacity: 0.8,
      stroke: { width: 2.5, color: { r: 170, g: 187, b: 204, a: 0.6 } } });
    const styled = editor.state.document;
    change('[data-stroke-alpha]', '25');
    expect(editor.state.document.annotations[1]).toMatchObject({ opacity: 0.8,
      stroke: { width: 2.5, color: { r: 170, g: 187, b: 204, a: 0.25 } } });
    expect(editor.undo().document).toBe(styled);

    const picker = input('[data-stroke-color]').closest('[data-color-picker]')!;
    const hue = picker.querySelector<HTMLInputElement>('[data-color-hue]')!;
    hue.value = '120';
    hue.dispatchEvent(new Event('input'));
    hue.dispatchEvent(new Event('change'));
    expect(editor.state.document.annotations[1]).toMatchObject({ stroke: { color: { r: 170, g: 204, b: 170, a: 0.6 } } });
    expect(editor.undo().document).toBe(styled);
    picker.querySelector<HTMLButtonElement>('[data-color-transparent]')!.click();
    expect(editor.state.document.annotations[1]).toMatchObject({ stroke: { color: { r: 170, g: 187, b: 204, a: 0 } } });
    expect(editor.undo().document).toBe(styled);
    expect(errors).toEqual([]);
  });
});
