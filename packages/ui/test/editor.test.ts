import { afterEach, describe, expect, it, vi } from 'vitest';
import { server, userEvent } from 'vitest/browser';
import { commands } from './browser-commands.js';
import { annotationState } from './annotations.js';
import { mountEditor } from '../src/index.js';
import type { ImageEditorExport, ImageEditorOptions } from '../src/index.js';
import { resolveLabels } from '../src/labels.js';

const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.restoreAllMocks();
  await commands.uiPointer('release');
});

function imageCanvas(width = 24, height = 16): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(80, 120, 160)';
  context.fillRect(0, 0, width, height);
  return canvas;
}

async function imageFile(name = 'photo.png', width = 24, height = 16): Promise<File> {
  const canvas = imageCanvas(width, height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('PNG encoding failed.')), 'image/png',
  ));
  return new File([blob], name, { type: 'image/png' });
}

function fixture(options: ImageEditorOptions = { onExport() {} }, width = 900, height?: number) {
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  if (height !== undefined) container.style.height = `${height}px`;
  const sibling = document.createElement('button');
  sibling.textContent = 'Host control';
  container.append(sibling);
  document.body.append(container);
  const editor = mountEditor(container, options);
  const host = container.querySelector<HTMLElement>('[data-image-editor]')!;
  const root = host.shadowRoot!;
  function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const value = root.querySelector<T>(selector);
    if (!value) throw new Error(`Missing test control: ${selector}`);
    return value;
  }
  async function drawLine(width = 100, height = 80): Promise<void> {
    element('[data-line]').click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    // Start outside the central rectangle used by styling and selection tests.
    await commands.uiPointer('down', canvas.width / 2 - width * 0.4, canvas.height / 2 + height * 0.15);
    await commands.uiPointer('up', canvas.width / 2 + width * 0.25, canvas.height / 2 - height * 0.15);
    element('[data-line]').click(); // Return to selection for editing tests.
  }
  cleanup.push(() => container.remove(), editor.destroy);
  return { editor, root, container, host, sibling, element, drawLine };
}

function escape(target: HTMLElement): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
}

// Dialog libraries prevent Escape's default before the editor sees it, to stay open: Radix does so in
// the capture phase on document. The editor's own Escape must keep working inside them.
function preventEscapeOnPage(): void {
  const prevent = (event: KeyboardEvent): void => { if (event.key === 'Escape') event.preventDefault(); };
  document.addEventListener('keydown', prevent, true);
  cleanup.push(() => document.removeEventListener('keydown', prevent, true));
}

async function drawRectangle(element: ReturnType<typeof fixture>['element'], width = 100, height = 80): Promise<void> {
  const button = element('[data-rectangle]');
  button.click();
  const canvas = element('[data-preview]').getBoundingClientRect();
  await commands.uiPointer('down', canvas.width / 2 - width * 0.2, canvas.height / 2 - height * 0.2);
  await commands.uiPointer('up', canvas.width / 2 + width * 0.2, canvas.height / 2 + height * 0.2);
  button.click(); // Return to selection for editing tests.
}

function previewValue(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function commitValue(input: HTMLInputElement, value: string): void {
  previewValue(input, value);
  input.dispatchEvent(new Event('change'));
}

function customStrokeWidth(element: ReturnType<typeof fixture>['element']): HTMLInputElement {
  const preset = element<HTMLSelectElement>('[data-stroke-preset]');
  preset.value = 'custom';
  preset.dispatchEvent(new Event('change'));
  return element<HTMLInputElement>('[data-stroke-width]');
}

function openColor(input: HTMLInputElement): void {
  input.closest('[data-color-picker]')!.querySelector<HTMLButtonElement>('[data-color-trigger]')!.click();
}

describe('embeddable editor', () => {
  it.each([304, 1100])('reverts all edits to the original image with one recoverable undo at %spx', async width => {
    const results: ImageEditorExport[] = [];
    const { editor, root, element, drawLine } = fixture({ onExport(result) { results.push(result); } }, width);
    const revert = element<HTMLButtonElement>('[data-revert]');
    expect(revert.disabled).toBe(true);
    await editor.loadImage(imageCanvas(400, 280), 'original.png');
    expect(Number(getComputedStyle(revert).opacity)).toBe(.38);
    expect(revert.getBoundingClientRect().right).toBeLessThan(element('.view-tools').getBoundingClientRect().left);
    expect(element('.view-tools').getBoundingClientRect().right).toBeLessThan(element('[data-export]').getBoundingClientRect().left);
    await drawRectangle(element);
    await drawLine();
    element('[data-text]').click();
    await userEvent.keyboard('Caption{Enter}');
    element('[data-tool="crop"]').click();
    for (const [key, value] of [['width', '300'], ['height', '200'], ['x', '20'], ['y', '10']]) {
      commitValue(element<HTMLInputElement>(`[data-crop-field="${key}"]`), value!);
    }
    element('[data-orientation="right"]').click();
    element('[data-orientation="horizontal"]').click();
    element('[data-orientation="vertical"]').click();
    element('[data-tool="finetune"]').click();
    for (const [key, value] of [['brightness', '145'], ['contrast', '135'], ['saturation', '140'], ['exposure', '75']]) {
      commitValue(element<HTMLInputElement>(`[data-${key}-slider]`), value!);
    }
    element('[data-tool="resize"]').click();
    commitValue(element<HTMLInputElement>('[data-output-width]'), '150');
    const editedSize = element('[data-image-info]').textContent;
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    zoom.value = '1.5';
    zoom.dispatchEvent(new Event('change'));
    expect(Number(getComputedStyle(revert).opacity)).toBe(1);
    await userEvent.click(revert);
    expect(Number(getComputedStyle(revert).opacity)).toBe(.38);
    expect(element('[data-image-info]').textContent).toContain('original.png · 400 × 280');
    expect(annotationState(root).count).toBe(0);
    expect(element<HTMLSelectElement>('[data-zoom]').value).toBe('fit');
    expect(element<HTMLInputElement>('[data-output-width]').valueAsNumber).toBe(400);
    expect(element<HTMLInputElement>('[data-output-height]').valueAsNumber).toBe(280);
    expect(element<HTMLInputElement>('[data-aspect-lock]').checked).toBe(true);
    for (const key of ['brightness', 'contrast', 'saturation', 'exposure']) {
      expect(element<HTMLInputElement>(`[data-${key}-slider]`).valueAsNumber).toBe(key === 'exposure' ? 0 : 100);
    }
    element('[data-export]').click();
    await expect.poll(() => results.length, { timeout: 5000 }).toBe(1);
    const bitmap = await createImageBitmap(results[0]!.blob);
    try {
      expect([bitmap.width, bitmap.height]).toEqual([400, 280]);
      const target = imageCanvas(400, 280);
      const context = target.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      expect(Array.from(context.getImageData(200, 140, 1, 1).data)).toEqual([80, 120, 160, 255]);
    } finally { bitmap.close(); }
    element('[data-undo]').click();
    expect(element('[data-image-info]').textContent).toBe(editedSize);
    expect(Number(getComputedStyle(revert).opacity)).toBe(1);
    expect(annotationState(root).count).toBe(3);
    expect(element<HTMLInputElement>('[data-brightness-slider]').valueAsNumber).toBe(145);
    expect(element<HTMLInputElement>('[data-exposure-slider]').valueAsNumber).toBe(75);
    element('[data-redo]').click();
    expect(annotationState(root).count).toBe(0);
    expect(Number(getComputedStyle(revert).opacity)).toBe(.38);
    expect(element('[data-image-info]').textContent).toContain('400 × 280');
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it('reverts unfinished interactions and invalid fields, preserves redo, and uses the latest loaded source', async () => {
    const { editor, element } = fixture();
    await editor.loadImage(imageCanvas(120, 80));
    element('[data-tool="finetune"]').click();
    const revert = element<HTMLButtonElement>('[data-revert]');
    const brightness = element<HTMLInputElement>('[data-brightness-slider]');
    commitValue(brightness, '140');
    expect(Number(getComputedStyle(revert).opacity)).toBe(1);
    element('[data-undo]').click();
    expect(Number(getComputedStyle(revert).opacity)).toBe(.38);
    element('[data-tool="crop"]').click();
    commitValue(element<HTMLInputElement>('[data-crop-field="width"]'), '60');
    // A crop applies at once, as its own undo step.
    expect(element('[data-image-info]').textContent).toContain('60 × 80');
    expect(Number(getComputedStyle(revert).opacity)).toBe(1);
    await userEvent.click(revert);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    expect(element<HTMLButtonElement>('[data-redo]').disabled).toBe(true);
    // Revert returns to Crop with a fresh frame over the whole image.
    expect(element('[data-panel="crop"]').hidden).toBe(false);
    expect(element<HTMLInputElement>('[data-crop-field="width"]').valueAsNumber).toBe(120);
    element('[data-tool="resize"]').click();
    const size = element<HTMLInputElement>('[data-output-width]');
    previewValue(size, '0');
    await userEvent.click(revert);
    expect(size.valueAsNumber).toBe(120);
    expect(element('[data-image-info]').textContent).toContain('120 × 80');
    element('[data-tool="finetune"]').click();
    commitValue(brightness, '140');
    brightness.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    previewValue(brightness, '180');
    // Revert must cancel a held gesture without allowing its late events to reapply it.
    revert.click();
    previewValue(brightness, '181');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(brightness.valueAsNumber).toBe(100);
    element('[data-undo]').click();
    expect(brightness.valueAsNumber).toBe(140);
    await editor.loadImage(imageCanvas(60, 90), 'replacement.png');
    element('[data-orientation="right"]').click();
    await userEvent.click(revert);
    expect(element('[data-image-info]').textContent).toContain('replacement.png · 60 × 90');
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each([
    ['line', 360], ['line', 1100], ['rectangle', 360], ['rectangle', 1100], ['text', 360], ['text', 1100],
  ] as const)('floats a delete button beside selected %s at %spx and preserves undo and native text editing', async (kind, width) => {
    const { editor, root, element } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const box = canvas.getBoundingClientRect();
    if (kind === 'text') {
      element('[data-text]').click();
      await userEvent.keyboard('Caption{Enter}');
    } else {
      element(`[data-${kind}]`).click();
      await commands.uiPointer('down', box.width / 2 - 30, box.height / 2 - 20);
      await commands.uiPointer('up', box.width / 2 + 30, box.height / 2 + 20);
    }
    expect(root.querySelector('[data-annotations]')).toBeNull();
    const remove = element<HTMLButtonElement>('[data-delete]');
    const scene = annotationState(root);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await expect.poll(() => remove.hidden).toBe(false);
    const initial = remove.getBoundingClientRect();
    expect(initial.left).toBeGreaterThanOrEqual(box.left);
    expect(initial.right).toBeLessThanOrEqual(box.right);
    expect(initial.top).toBeGreaterThanOrEqual(box.top);
    expect(initial.bottom).toBeLessThanOrEqual(box.bottom);
    const outline = root.querySelector<SVGGraphicsElement>('[data-outline]')!;
    const bounds = outline.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2 - box.left;
    const y = bounds.top + bounds.height / 2 - box.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('up', x + 12, y + 8);
    await expect.poll(() => remove.hidden).toBe(false);
    await expect.poll(() => remove.getBoundingClientRect().left).toBeCloseTo(initial.left + 12, 0);
    expect(remove.getBoundingClientRect().top).toBeCloseTo(initial.top + 8, 0);
    await commands.uiPointer('down', 2, 2);
    await commands.uiPointer('up', 2, 2);
    await expect.poll(() => remove.hidden).toBe(true);
    canvas.focus();
    await userEvent.keyboard('{Home}');
    await expect.poll(() => remove.hidden).toBe(false);
    await userEvent.click(remove);
    expect(scene.count).toBe(0);
    expect(root.activeElement).toBe(canvas);
    expect(remove.hidden).toBe(true);
    element('[data-undo]').click();
    expect(scene.count).toBe(1);
    canvas.focus();
    await userEvent.keyboard('{Home}');
    if (kind === 'text') {
      await userEvent.keyboard('{Enter}New{Backspace}');
      expect(element<HTMLInputElement>('[data-inline-text]').value).toBe('Ne');
      expect(scene.count).toBe(1);
      // A native click must keep pending typing before deleting the object.
      await expect.poll(() => remove.hidden).toBe(false);
      await userEvent.click(remove);
      expect(scene.count).toBe(0);
      element('[data-undo]').click();
      canvas.focus();
      await userEvent.keyboard('{Home}{Enter}');
      expect(element<HTMLInputElement>('[data-inline-text]').value).toBe('Ne');
      await userEvent.keyboard('{Enter}');
    }
    canvas.focus();
    await userEvent.keyboard('{Delete}');
    expect(scene.count).toBe(0);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each(['line', 'rectangle'] as const)('keeps chosen %s styles for later shapes without adopting an old selection or a canceled edit', async tool => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    const button = element(`[data-${tool}]`);
    button.click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    async function draw(x: number, y: number): Promise<void> {
      const left = canvas.width / 2 - 50, top = canvas.height / 2 - 40;
      await commands.uiPointer('down', left + x, top + y);
      await commands.uiPointer('up', left + x + 20, top + y + 10);
    }
    await draw(10, 10);
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const firstId = list.selectedId;
    await draw(60, 10);
    const secondId = list.selectedId;
    const preset = element<HTMLSelectElement>('[data-stroke-preset]');
    preset.value = [...preset.options].find(option => option.text === 'Large')!.value;
    preset.dispatchEvent(new Event('change'));
    commitValue(element<HTMLInputElement>('[data-stroke-color]'), '#087bdf');
    commitValue(element<HTMLInputElement>('[data-stroke-alpha]'), '35');
    if (tool === 'rectangle') {
      commitValue(element<HTMLInputElement>('[data-fill-color]'), '#ff861b');
      commitValue(element<HTMLInputElement>('[data-fill-alpha]'), '40');
    }
    await draw(60, 50);
    expect(list.count).toBe(3);
    expect(preset.selectedOptions[0]!.text).toBe('Large');
    expect(element<HTMLInputElement>('[data-stroke-width]').valueAsNumber).toBe(2);
    expect(element<HTMLInputElement>('[data-stroke-color]').value).toBe('#087bdf');
    expect(element<HTMLInputElement>('[data-stroke-alpha]').valueAsNumber).toBe(35);
    if (tool === 'rectangle') {
      expect(element<HTMLInputElement>('[data-fill-color]').value).toBe('#ff861b');
      expect(element<HTMLInputElement>('[data-fill-alpha]').valueAsNumber).toBe(40);
    }
    const width = customStrokeWidth(element);
    previewValue(width, '9');
    await userEvent.keyboard('{Escape}');
    expect(width.valueAsNumber).toBe(2);
    list.select(firstId);
    expect(width.valueAsNumber).toBe(1);
    // Choosing only a color on a thin older shape must keep the Large width preference.
    commitValue(element<HTMLInputElement>('[data-stroke-color]'), '#ff4444');
    if (tool === 'rectangle') commitValue(element<HTMLInputElement>('[data-fill-color]'), '#ffdf28');
    button.click();
    await draw(10, 50);
    expect(list.count).toBe(4);
    expect(preset.selectedOptions[0]!.text).toBe('Large');
    expect(width.valueAsNumber).toBe(2);
    expect(element<HTMLInputElement>('[data-stroke-color]').value).toBe('#ff4444');
    expect(element<HTMLInputElement>('[data-stroke-alpha]').valueAsNumber).toBe(35);
    if (tool === 'rectangle') {
      expect(element<HTMLInputElement>('[data-fill-color]').value).toBe('#ffdf28');
      expect(element<HTMLInputElement>('[data-fill-alpha]').valueAsNumber).toBe(40);
    }
    element('[data-undo]').click();
    expect(list.count).toBe(3);
    list.select(secondId);
    // Opacity alone must likewise preserve the most recently chosen RGB values.
    commitValue(element<HTMLInputElement>('[data-stroke-alpha]'), '60');
    if (tool === 'rectangle') {
      commitValue(element<HTMLInputElement>('[data-fill-alpha]'), '65');
      element<HTMLInputElement>('[data-no-fill]').click();
    }
    button.click();
    await draw(10, 50);
    expect(list.count).toBe(4);
    expect(preset.selectedOptions[0]!.text).toBe('Large');
    expect(element<HTMLInputElement>('[data-stroke-color]').value).toBe('#ff4444');
    expect(element<HTMLInputElement>('[data-stroke-alpha]').valueAsNumber).toBe(60);
    if (tool === 'rectangle') {
      const noFill = element<HTMLInputElement>('[data-no-fill]');
      expect(noFill.checked).toBe(true);
      noFill.click();
      expect(element<HTMLInputElement>('[data-fill-color]').value).toBe('#ffdf28');
      expect(element<HTMLInputElement>('[data-fill-alpha]').valueAsNumber).toBe(65);
    }
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each([360, 1100])('uses palette colors and width presets, groups color drags, and cancels opacity at %spx', async width => {
    const { editor, root, sibling, element } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(100, 80));
    await drawRectangle(element);
    const preset = element<HTMLSelectElement>('[data-stroke-preset]');
    preset.value = [...preset.options].find(option => option.text === 'Large')!.value;
    preset.dispatchEvent(new Event('change'));
    expect(element<HTMLInputElement>('[data-stroke-width]').valueAsNumber).toBe(2);
    expect(element('[data-custom-width]').hidden).toBe(true);
    element('[data-undo]').click();
    expect(preset.value).toBe('1');

    const stroke = element<HTMLInputElement>('[data-stroke-color]');
    const strokeControl = stroke.closest<HTMLElement>('[data-color-picker]')!;
    await userEvent.click(strokeControl.querySelector<HTMLButtonElement>('[data-color-trigger]')!);
    const strokePopup = strokeControl.querySelector<HTMLElement>('[data-color-popover]')!;
    expect(strokePopup.matches(':popover-open')).toBe(true);
    await userEvent.click(strokeControl.querySelector<HTMLButtonElement>('[aria-label="Blue"]')!);
    expect(stroke.value).toBe('#087bdf');
    element('[data-undo]').click();
    expect(stroke.value).toBe('#1de0bc');
    element('[data-redo]').click();
    expect(stroke.value).toBe('#087bdf');

    const fill = element<HTMLInputElement>('[data-fill-color]');
    const fillControl = fill.closest<HTMLElement>('[data-color-picker]')!;
    await userEvent.click(fillControl.querySelector<HTMLButtonElement>('[data-color-trigger]')!);
    expect(strokePopup.matches(':popover-open')).toBe(false);
    const popup = fillControl.querySelector<HTMLElement>('[data-color-popover]')!;
    const bounds = popup.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    const triggerBounds = fillControl.querySelector('[data-color-trigger]')!.getBoundingClientRect();
    expect(bounds.right <= triggerBounds.left || bounds.left >= triggerBounds.right ||
      bounds.bottom <= triggerBounds.top || bounds.top >= triggerBounds.bottom).toBe(true);
    // On desktop the picker opens beside the style card, over the image, never over the other fields.
    if (width >= 900) expect(bounds.right).toBeLessThanOrEqual(element('.style-card').getBoundingClientRect().left);
    const field = fillControl.querySelector<HTMLElement>('[data-color-field]')!.getBoundingClientRect();
    const canvas = element('[data-preview]').getBoundingClientRect();
    const x = field.left - canvas.left, y = field.top - canvas.top;
    const originalFill = fill.value;
    await commands.uiPointer('down', x + field.width * .25, y + field.height * .25);
    await commands.uiPointer('move', x + field.width * .75, y + field.height * .5);
    expect(fill.value).not.toBe(originalFill);
    await commands.uiPointer('up', x + field.width * .6, y + field.height * .4);
    const changed = fill.value;
    element('[data-undo]').click();
    expect(fill.value).toBe(originalFill);
    element('[data-redo]').click();
    expect(fill.value).toBe(changed);

    const alpha = element<HTMLInputElement>('[data-fill-alpha]');
    const track = alpha.getBoundingClientRect();
    const alphaX = track.left - canvas.left, alphaY = track.top - canvas.top + track.height / 2;
    await commands.uiPointer('down', alphaX + track.width * .8, alphaY);
    await commands.uiPointer('move', alphaX + track.width * .25, alphaY);
    expect(alpha.valueAsNumber).not.toBe(18);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('move', alphaX + track.width * .1, alphaY);
    await commands.uiPointer('up', alphaX + track.width * .1, alphaY);
    expect(alpha.valueAsNumber).toBe(18);
    expect(popup.matches(':popover-open')).toBe(false);
    expect(root.activeElement).toBe(fillControl.querySelector('[data-color-trigger]'));
    expect(fill.value).toBe(changed);
    await userEvent.click(fillControl.querySelector<HTMLButtonElement>('[data-color-trigger]')!);
    const opacity = alpha.getBoundingClientRect();
    const opacityX = opacity.left - canvas.left, opacityY = opacity.top - canvas.top + opacity.height / 2;
    // Start on the thumb: WebKit track clicks jump without starting a drag.
    await commands.uiPointer('down', opacityX + opacity.width * .18, opacityY);
    await commands.uiPointer('move', opacityX + opacity.width * .6, opacityY);
    await commands.uiPointer('up', opacityX + opacity.width * .65, opacityY);
    const changedAlpha = alpha.valueAsNumber;
    expect(changedAlpha).toBeGreaterThan(60);
    element('[data-undo]').click();
    expect(alpha.valueAsNumber).toBe(18);
    element('[data-redo]').click();
    expect(alpha.valueAsNumber).toBe(changedAlpha);
    await userEvent.click(sibling);
    expect(popup.matches(':popover-open')).toBe(false);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each([360, 1100])('draws multiple rectangles in either direction and keeps selection, resizing, and undo usable at %spx', async width => {
    const { editor, root, element } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(100, 80));
    const button = element('[data-rectangle]');
    button.click();
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    expect(list.count).toBe(0);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    const canvas = element('[data-preview]').getBoundingClientRect();
    const position = (x: number, y: number) => ({ x: canvas.width / 2 + x - 50, y: canvas.height / 2 + y - 40 });
    const firstStart = position(10, 10);
    const firstEnd = position(35, 30);
    await commands.uiPointer('down', firstStart.x, firstStart.y);
    await commands.uiPointer('up', firstEnd.x, firstEnd.y);
    const secondStart = position(90, 70);
    const secondEnd = position(60, 45);
    await commands.uiPointer('down', secondStart.x, secondStart.y);
    await commands.uiPointer('up', secondEnd.x, secondEnd.y);
    expect(list.count).toBe(2);
    const selectedId = list.selectedId;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    // Stay clear of the selected rectangle's handles, which sit outside its stroke,
    // and of its delete button above it.
    const empty = position(20, 60);
    await commands.uiPointer('down', empty.x, empty.y);
    await commands.uiPointer('up', empty.x, empty.y);
    expect(list.selectedId).toBe('');
    await expect.poll(() => root.querySelector('[data-resize-handles]')!.getAttribute('visibility')).toBe('hidden');
    const inside = position(75, 55);
    await commands.uiPointer('down', inside.x, inside.y);
    await commands.uiPointer('up', inside.x, inside.y);
    expect(list.selectedId).toBe(selectedId);
    const corner = root.querySelector('[data-resize-corner="nw"] ellipse:last-child')!;
    await expect.poll(() => corner.getBoundingClientRect().width).toBeGreaterThan(0);
    const beforeMove = corner.getBoundingClientRect();
    await commands.uiPointer('down', inside.x, inside.y);
    await commands.uiPointer('up', inside.x + 8, inside.y + 4);
    expect(list.count).toBe(2);
    expect(list.selectedId).toBe(selectedId);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await expect.poll(() => corner.getBoundingClientRect().left).toBeCloseTo(beforeMove.left + 8);
    expect(corner.getBoundingClientRect().top).toBeCloseTo(beforeMove.top + 4);
    element('[data-undo]').click();
    await expect.poll(() => corner.getBoundingClientRect().left).toBeCloseTo(beforeMove.left);
    const bounds = corner.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2 - canvas.left;
    const y = bounds.top + bounds.height / 2 - canvas.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('up', x - 5, y - 5);
    await expect.poll(() => corner.getBoundingClientRect().left).toBeCloseTo(bounds.left - 5);
    element('[data-undo]').click();
    await expect.poll(() => corner.getBoundingClientRect().left).toBeCloseTo(bounds.left);
    element('[data-undo]').click();
    expect(list.count).toBe(1);
    element('[data-undo]').click();
    expect(list.count).toBe(0);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    element('[data-line]').click();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(element('[data-line]').getAttribute('aria-pressed')).toBe('true');
    button.click();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(element('[data-line]').getAttribute('aria-pressed')).toBe('false');
    escape(element('[data-preview]'));
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each([false, true])('deselects a line on empty image or canvas space with drawing mode %s', async drawing => {
    const { editor, root, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    const line = element('[data-line]');
    line.click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    await commands.uiPointer('down', canvas.width / 2 - 25, canvas.height / 2 + 12);
    await commands.uiPointer('up', canvas.width / 2 + 25, canvas.height / 2 - 12);
    if (!drawing) line.click();
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const id = list.selectedId;
    expect(id).not.toBe('');
    commitValue(element<HTMLInputElement>('[data-stroke-width]'), '3');
    element('[data-undo]').click(); // Leave a redo entry that a selection change must preserve.
    await commands.uiPointer('down', canvas.width / 2 - 40, canvas.height / 2 - 30);
    await commands.uiPointer('up', canvas.width / 2 - 39, canvas.height / 2 - 29);
    expect(list.selectedId).toBe('');
    expect(list.count).toBe(1);
    expect(element('[data-shape-controls]').hidden).toBe(!drawing);
    await expect.poll(() => root.querySelector('[data-line-handles]')!.getAttribute('visibility')).toBe('hidden');
    expect(element<HTMLButtonElement>('[data-redo]').disabled).toBe(false);
    expect(line.getAttribute('aria-pressed')).toBe(String(drawing));

    // Clicking a line can select it again before an empty margin click clears it.
    await commands.uiPointer('down', canvas.width / 2, canvas.height / 2);
    await commands.uiPointer('up', canvas.width / 2, canvas.height / 2);
    expect(list.selectedId).toBe(id);
    await commands.uiPointer('down', 2, 2);
    await commands.uiPointer('up', 2, 2);
    expect(list.selectedId).toBe('');
    expect(list.count).toBe(1);
    await expect.poll(() => root.querySelector('[data-outline]')!.getAttribute('visibility')).toBe('hidden');
    expect(element<HTMLButtonElement>('[data-redo]').disabled).toBe(false);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it('arms Line without inserting a preset, draws repeatedly, and returns to moving annotations after Escape or Done', async () => {
    const { editor, root, sibling, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    const line = element('[data-line]');
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    line.click();
    expect(line.getAttribute('aria-pressed')).toBe('true');
    expect(list.count).toBe(0);
    const canvas = element('[data-preview]').getBoundingClientRect();
    const x = canvas.width / 2 - 40;
    const y = canvas.height / 2 - 20;
    sibling.focus();
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x + 40, y + 20);
    expect(list.count).toBe(1);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(list.count).toBe(0);
    expect(line.getAttribute('aria-pressed')).toBe('false');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);

    line.click();
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('up', x + 40, y + 20);
    const firstId = list.selectedId;
    await commands.uiPointer('down', x + 10, y + 40);
    await commands.uiPointer('up', x + 50, y + 40);
    expect(list.count).toBe(2);
    expect(line.getAttribute('aria-pressed')).toBe('true');
    element('[data-undo]').click();
    expect(list.count).toBe(1);
    element('[data-undo]').click();
    expect(list.count).toBe(0);
    element('[data-redo]').click();
    element('[data-redo]').click();
    expect(list.count).toBe(2);
    expect(line.getAttribute('aria-pressed')).toBe('true');
    element('[data-export]').click();
    expect(line.getAttribute('aria-pressed')).toBe('false');
    await expect.poll(() => element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    // Removing the drawing surface's hit area must restore ordinary body dragging.
    await commands.uiPointer('down', x + 20, y + 10);
    await commands.uiPointer('up', x + 28, y + 14);
    expect(list.selectedId).toBe(firstId);
    expect(list.count).toBe(2);
    const end = root.querySelector('[data-line-endpoint="end"] ellipse:last-child')!;
    await expect.poll(() => {
      const bounds = end.getBoundingClientRect();
      return bounds.left + bounds.width / 2 - canvas.left;
    }).toBeCloseTo(canvas.width / 2 + 8);
  });

  it('exits drawing on tool or annotation selection changes and cancels an unfinished line on image replacement', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    const line = element('[data-line]');
    line.click();
    element('[data-tool="crop"]').click();
    expect(line.getAttribute('aria-pressed')).toBe('false');
    element('[data-tool="annotate"]').click();
    line.click();
    await drawRectangle(element);
    expect(line.getAttribute('aria-pressed')).toBe('false');
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const rectangleId = list.selectedId;
    line.click();
    list.select(rectangleId);
    expect(line.getAttribute('aria-pressed')).toBe('false');
    expect(list.selectedId).toBe(rectangleId);
    line.click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    await commands.uiPointer('down', canvas.width / 2 - 40, canvas.height / 2 - 20);
    await commands.uiPointer('move', canvas.width / 2 - 10, canvas.height / 2);
    expect(list.count).toBe(2);
    await editor.loadImage(imageCanvas(60, 40));
    await commands.uiPointer('release');
    expect(line.getAttribute('aria-pressed')).toBe('false');
    expect(list.count).toBe(0);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it('commits pending line styling before an endpoint drag and previews the same pixels as export', async () => {
    const exports: Blob[] = [];
    const { editor, root, element, drawLine } = fixture({ onExport: ({ blob }) => { exports.push(blob); } }, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    await drawLine();
    const width = customStrokeWidth(element);
    width.focus();
    previewValue(width, '4');
    const end = root.querySelector('[data-line-endpoint="end"] ellipse:last-child')!;
    const start = root.querySelector('[data-line-endpoint="start"] ellipse:last-child')!;
    await expect.poll(() => end.getBoundingClientRect().width).toBeGreaterThan(0);
    const initialEnd = end.getBoundingClientRect();
    const initialStart = start.getBoundingClientRect();
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const bounds = canvas.getBoundingClientRect();
    const x = initialEnd.left + initialEnd.width / 2 - bounds.left;
    const y = initialEnd.top + initialEnd.height / 2 - bounds.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x + 12, y - 8);
    expect(width.matches(':disabled')).toBe(true);
    await commands.uiPointer('up', x + 12, y - 8);
    expect(width.matches(':disabled')).toBe(false);
    await expect.poll(() => end.getBoundingClientRect().left).toBeCloseTo(initialEnd.left + 12);
    expect(start.getBoundingClientRect().left).toBeCloseTo(initialStart.left);
    expect(start.getBoundingClientRect().top).toBeCloseTo(initialStart.top);
    // At 100% zoom the endpoint moved from (75, 28) to (87, 20).
    const pixelX = Math.floor((bounds.width / 2 + 85 - 50) * canvas.width / bounds.width);
    const pixelY = Math.floor((bounds.height / 2 + 21 - 40) * canvas.height / bounds.height);
    const previewPixel = () => Array.from(canvas.getContext('2d')!.getImageData(pixelX, pixelY, 1, 1).data);
    await expect.poll(previewPixel).toEqual([29, 224, 188, 255]);
    element('[data-export]').click();
    await expect.poll(() => exports.length).toBe(1);
    const image = await createImageBitmap(exports[0]!);
    try {
      const target = imageCanvas(100, 80);
      const context = target.getContext('2d')!;
      context.drawImage(image, 0, 0);
      expect(Array.from(context.getImageData(85, 21, 1, 1).data)).toEqual(previewPixel());
    } finally { image.close(); }
    element('[data-undo]').click();
    await expect.poll(() => end.getBoundingClientRect().left).toBeCloseTo(initialEnd.left);
    expect(width.valueAsNumber).toBe(4);
    element('[data-undo]').click();
    expect(width.valueAsNumber).toBe(1);
    element('[data-redo]').click();
    element('[data-redo]').click();
    await expect.poll(() => end.getBoundingClientRect().left).toBeCloseTo(initialEnd.left + 12);
  });

  it('previews rectangle styling, exports the same paint, and groups each field edit in history', async () => {
    const exports: Blob[] = [];
    const { editor, element } = fixture({ onExport: ({ blob }) => { exports.push(blob); } }, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    const width = customStrokeWidth(element);
    const stroke = element<HTMLInputElement>('[data-stroke-color]');
    const fill = element<HTMLInputElement>('[data-fill-color]');
    const noFill = element<HTMLInputElement>('[data-no-fill]');
    const canvas = element<HTMLCanvasElement>('[data-preview]');

    function previewPixel(x: number, y: number): number[] {
      const bounds = canvas.getBoundingClientRect();
      const bitmapX = canvas.width / 2 + (x - 50) * canvas.width / bounds.width;
      const bitmapY = canvas.height / 2 + (y - 40) * canvas.height / bounds.height;
      return Array.from(canvas.getContext('2d')!.getImageData(Math.floor(bitmapX), Math.floor(bitmapY), 1, 1).data);
    }

    previewValue(width, '4');
    previewValue(width, '6');
    width.dispatchEvent(new Event('change'));
    commitValue(stroke, '#ff0000');
    commitValue(fill, '#0000ff');
    await expect.poll(() => previewPixel(30, 40)).toEqual([255, 0, 0, 255]);
    // Changing RGB retains the rectangle's original translucent fill alpha.
    await expect.poll(() => previewPixel(50, 40).slice(1)).toEqual([98, 177, 255]);
    // Canvas backends differ by one byte when rounding this alpha blend.
    const red = previewPixel(50, 40)[0]!;
    expect(red).toBeGreaterThanOrEqual(65);
    expect(red).toBeLessThanOrEqual(66);
    noFill.click();
    expect(fill.disabled).toBe(true);
    await expect.poll(() => previewPixel(50, 40)).toEqual([80, 120, 160, 255]);

    // Done also commits an unfinished color edit without requiring a blur.
    previewValue(stroke, '#ff8800');
    element('[data-export]').click();
    await expect.poll(() => exports.length).toBe(1);
    const image = await createImageBitmap(exports[0]!);
    try {
      const png = document.createElement('canvas');
      png.width = image.width;
      png.height = image.height;
      const context = png.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const strokePixel = Array.from(context.getImageData(30, 40, 1, 1).data);
      expect(strokePixel).toEqual([255, 136, 0, 255]);
      await expect.poll(() => previewPixel(30, 40)).toEqual(strokePixel);
      expect(Array.from(context.getImageData(50, 40, 1, 1).data)).toEqual([80, 120, 160, 255]);
    } finally {
      image.close();
    }

    element('[data-undo]').click();
    expect(stroke.value).toBe('#ff0000');
    expect(noFill.checked).toBe(true);
    element('[data-undo]').click();
    expect(noFill.checked).toBe(false);
    expect(fill.value).toBe('#0000ff');
    element('[data-undo]').click();
    expect(fill.value).toBe('#1de0bc');
    element('[data-undo]').click();
    expect(stroke.value).toBe('#1de0bc');
    element('[data-undo]').click();
    expect(width.valueAsNumber).toBe(1);
    element('[data-redo]').click();
    expect(width.valueAsNumber).toBe(6);
  });

  it('keeps line and rectangle styles independent and remembers a disabled fill across selection changes', async () => {
    const { editor, element, drawLine } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    const annotations = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const rectangleId = annotations.selectedId;
    const stroke = element<HTMLInputElement>('[data-stroke-color]');
    const width = customStrokeWidth(element);
    const fill = element<HTMLInputElement>('[data-fill-color]');
    const noFill = element<HTMLInputElement>('[data-no-fill]');
    commitValue(fill, '#ffcc00');
    noFill.click();

    await drawLine();
    const lineId = annotations.selectedId;
    expect(element('[data-rectangle-fill-controls]').hidden).toBe(true);
    expect(stroke.value).toBe('#1de0bc');
    previewValue(width, '2.5');
    commitValue(width, '4.5');
    commitValue(stroke, '#2233ff');
    element('[data-text]').click();
    expect(element('[data-shape-controls]').hidden).toBe(true);
    expect(element('[data-text-controls]').hidden).toBe(false);
    expect(element<HTMLInputElement>('[data-text-color]').value).toBe('#ffffff');

    annotations.select(rectangleId);
    expect(width.valueAsNumber).toBe(1);
    expect(stroke.value).toBe('#1de0bc');
    expect(noFill.checked).toBe(true);
    expect(fill.value).toBe('#ffcc00');
    noFill.click();
    expect(fill.disabled).toBe(false);
    expect(fill.value).toBe('#ffcc00');
    annotations.select(lineId);
    expect(width.valueAsNumber).toBe(4.5);
    expect(stroke.value).toBe('#2233ff');
    // A new shape must start on empty image space, away from the styled shapes.
    element('[data-rectangle]').click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    await commands.uiPointer('down', canvas.width / 2 - 40, canvas.height / 2 - 30);
    await commands.uiPointer('up', canvas.width / 2 - 30, canvas.height / 2 - 20);
    element('[data-rectangle]').click();
    expect(width.valueAsNumber).toBe(1);
    expect(stroke.value).toBe('#1de0bc');
    expect(fill.value).toBe('#ffcc00');
    expect(noFill.checked).toBe(false);
  });

  it('cancels invalid shape drafts and preserves a pending checkbox when changing fields without blur', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    const width = customStrokeWidth(element);
    const stroke = element<HTMLInputElement>('[data-stroke-color]');
    const fill = element<HTMLInputElement>('[data-fill-color]');
    const noFill = element<HTMLInputElement>('[data-no-fill]');
    width.focus();
    previewValue(width, '3');
    previewValue(width, '5');
    await userEvent.keyboard('{Escape}');
    expect(width.valueAsNumber).toBe(1);
    commitValue(stroke, '#aa0000');
    element('[data-undo]').click();
    commitValue(width, '0');
    expect(width.valueAsNumber).toBe(1);
    expect(element('[data-message]').textContent).toContain('greater than zero');
    expect(element<HTMLButtonElement>('[data-redo]').disabled).toBe(false);
    element('[data-redo]').click();
    expect(stroke.value).toBe('#aa0000');

    previewValue(width, '5');
    noFill.checked = true;
    noFill.dispatchEvent(new Event('input'));
    noFill.dispatchEvent(new Event('change'));
    expect(width.valueAsNumber).toBe(5);
    expect(noFill.checked).toBe(true);
    expect(fill.disabled).toBe(true);
    element('[data-undo]').click();
    expect(noFill.checked).toBe(false);
    expect(width.valueAsNumber).toBe(5);
    element('[data-undo]').click();
    expect(width.valueAsNumber).toBe(1);
    openColor(fill);
    fill.focus();
    previewValue(fill, '#0000ff');
    await userEvent.keyboard('{Escape}');
    expect(fill.value).toBe('#1de0bc');
  });

  it('fits compact shape controls and commits styling before a native drag or image replacement', async () => {
    const { editor, root, element } = fixture(undefined, 360);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    const panel = element('[data-panel="annotate"]').getBoundingClientRect();
    for (const input of element('[data-shape-controls]').querySelectorAll('[data-stroke-preset], [data-color-trigger], [data-no-fill]')) {
      const bounds = input.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.left).toBeGreaterThanOrEqual(panel.left);
      // Fractional grid tracks can exceed the edge by one Firefox layout unit (1/60 px).
      expect(bounds.right).toBeLessThanOrEqual(panel.right + 0.02);
      expect(bounds.bottom).toBeLessThan(element('.tool-rail').getBoundingClientRect().top);
    }
    const width = customStrokeWidth(element);
    width.focus();
    previewValue(width, '6');
    const outline = root.querySelector<SVGGraphicsElement>('[data-outline]')!;
    await expect.poll(() => outline.getBoundingClientRect().width).toBeGreaterThan(0);
    // The outline clears the stroke; measure after it redraws for the new width.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const bounds = outline.getBoundingClientRect();
    const canvas = element('[data-preview]').getBoundingClientRect();
    // The outline sits outside the stroke, so grab the filled center.
    const x = bounds.left + bounds.width / 2 - canvas.left;
    const y = bounds.top + bounds.height / 2 - canvas.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x + 12, y + 8);
    expect(width.matches(':disabled')).toBe(true);
    await commands.uiPointer('up', x + 12, y + 8);
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(bounds.left + 12);
    expect(width.valueAsNumber).toBe(6);
    element('[data-undo]').click();
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(bounds.left);
    expect(width.valueAsNumber).toBe(6);
    element('[data-undo]').click();
    expect(width.valueAsNumber).toBe(1);

    previewValue(element<HTMLInputElement>('[data-stroke-color]'), '#0000ff');
    await editor.loadImage(imageCanvas());
    element('[data-tool="annotate"]').click();
    expect(element('[data-marker]').getAttribute('aria-pressed')).toBe('true');
    expect(element('[data-shape-controls]').hidden).toBe(false);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    await drawRectangle(element, 24, 16);
    expect(width.valueAsNumber).toBe(1);
    expect(element<HTMLInputElement>('[data-stroke-color]').value).toBe('#1de0bc');
    expect(element<HTMLInputElement>('[data-no-fill]').checked).toBe(false);
  });

  it('defaults Annotate to Marker with pre-draw color and width controls and draws freehand paths', async () => {
    const { editor, root, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(120, 90));
    element('[data-tool="annotate"]').click();
    const marker = element<HTMLButtonElement>('[data-marker]');
    const shapeControls = element('[data-shape-controls]');
    const fillControls = element('[data-rectangle-fill-controls]');
    const strokeColor = element<HTMLInputElement>('[data-stroke-color]');
    const strokePreset = element<HTMLSelectElement>('[data-stroke-preset]');
    expect(marker.getAttribute('aria-pressed')).toBe('true');
    expect(shapeControls.hidden).toBe(false);
    expect(fillControls.hidden).toBe(true);
    expect(strokeColor.value).toBe('#9378ff');
    expect(strokePreset.value).toBe('1.5');

    // Change pre-draw Marker color and width before drawing without creating an undo entry.
    commitValue(strokeColor, '#3b82f6');
    strokePreset.value = '2';
    strokePreset.dispatchEvent(new Event('change'));
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);

    const canvas = element('[data-preview]').getBoundingClientRect();
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    await commands.uiPointer('move', cx - 20, cy - 10);
    const brushCursor = root.querySelector<SVGGElement>('[data-brush-cursor]')!;
    await expect.poll(() => brushCursor.getAttribute('visibility')).toBe('visible');
    expect(brushCursor.closest('[clip-path]')).toBeNull();
    expect(brushCursor.getBoundingClientRect().width).toBeGreaterThan(0);

    await commands.uiPointer('down', cx - 24, cy - 10);
    await commands.uiPointer('move', cx, cy + 8);
    await commands.uiPointer('move', cx + 24, cy - 6);
    await commands.uiPointer('up', cx + 28, cy + 4);

    const list = annotationState(root);
    expect(list.count).toBe(1);
    expect(list.selectedId).not.toBe('');
    expect(strokeColor.value).toBe('#3b82f6');
    expect(strokePreset.value).toBe('2');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);

    // Restyle the selected marker stroke, undo, and verify Escape disarms Marker and hides controls.
    commitValue(strokeColor, '#ff0000');
    expect(strokeColor.value).toBe('#ff0000');
    element('[data-undo]').click();
    expect(strokeColor.value).toBe('#3b82f6');
    element('[data-undo]').click();
    expect(list.count).toBe(0);
    escape(element('[data-preview]'));
    expect(marker.getAttribute('aria-pressed')).toBe('false');
    expect(shapeControls.hidden).toBe(true);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it.each([360, 1100])('edits text on the image without losing the caret, and keeps typing separate from dragging at %spx', async width => {
    const { editor, root, element } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    element('[data-text]').click();
    const inline = element<HTMLInputElement>('[data-inline-text]');
    const layer = element('[data-inline-text-layer]');
    const content = element<HTMLInputElement>('[data-text-content]');
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const outline = root.querySelector<SVGGraphicsElement>('[data-outline]')!;
    expect(root.activeElement).toBe(inline);
    await userEvent.keyboard('Hello');
    inline.setSelectionRange(1, 4);
    await userEvent.keyboard('i');
    expect(inline.value).toBe('Hio');
    expect(content.value).toBe('Hio');
    expect(inline.selectionStart).toBe(2);
    await userEvent.keyboard('{Enter}');
    expect(layer.hidden).toBe(true);
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');
    element('[data-redo]').click();
    expect(content.value).toBe('Hio');

    // Capture the text's position while selected. Activating a drawing tool hides
    // the outline, so its later client bounds cannot locate the text reliably.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await expect.poll(() => outline.getBoundingClientRect().width).toBeGreaterThan(0);
    const textBounds = outline.getBoundingClientRect();
    const canvasBounds = canvas.getBoundingClientRect();
    const textX = textBounds.left + textBounds.width / 2 - canvasBounds.left;
    const textY = textBounds.top + textBounds.height / 2 - canvasBounds.top;
    async function doubleClickText(): Promise<void> {
      await commands.uiPointer('double', textX, textY);
      expect(root.activeElement).toBe(inline);
    }
    await doubleClickText();
    await userEvent.keyboard('Discard');
    await userEvent.keyboard('{Escape}');
    expect(content.value).toBe('Hio');
    expect(layer.hidden).toBe(true);
    // Drawing uses an SVG surface above Canvas; existing text still needs to open.
    element('[data-line]').click();
    await doubleClickText();
    // IME confirmation must not submit or close the native editor.
    const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, cancelable: true });
    inline.dispatchEvent(composingEnter);
    expect(composingEnter.defaultPrevented).toBe(false);
    expect(layer.hidden).toBe(false);
    await userEvent.keyboard('Move me');
    const box = canvas.getBoundingClientRect();
    await commands.uiPointer('down', 5, 5);
    await commands.uiPointer('up', 5, 5);
    expect(layer.hidden).toBe(true);
    expect(content.value).toBe('Move me');
    expect(annotationState(root).selectedId).toBe('');
    annotationState(root).first();
    await expect.poll(() => outline.getBoundingClientRect().width).toBeGreaterThan(0);
    const before = outline.getBoundingClientRect();
    const x = before.left + before.width / 2 - box.left;
    const y = before.top + before.height / 2 - box.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x + 20, y + 10);
    await commands.uiPointer('up', x + 20, y + 10);
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(before.left + 20, 0);
    element('[data-undo]').click();
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(before.left, 0);
    expect(content.value).toBe('Move me');
    element('[data-undo]').click();
    expect(content.value).toBe('Hio');
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });

  it('keeps on-image text aligned with zoom and rotation, and reopens empty text without leaking drafts to another image', async () => {
    const { editor, root, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    element('[data-text]').click();
    const inline = element<HTMLInputElement>('[data-inline-text]');
    const layer = element('[data-inline-text-layer]');
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const outline = root.querySelector<SVGGraphicsElement>('[data-outline]')!;
    // Compare path geometry; browsers include non-scaling strokes differently in client bounds.
    const outlineLeft = () => {
      const bounds = outline.getBBox();
      return new DOMPoint(bounds.x, bounds.y).matrixTransform(outline.getScreenCTM()!).x;
    };
    // The outline follows the text's ink, which some fonts start up to a pixel left of the caret.
    const misaligned = () => Math.abs(outlineLeft() - inline.getBoundingClientRect().left);
    await expect.poll(misaligned).toBeLessThanOrEqual(1.5);
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    zoom.value = '0.5';
    zoom.dispatchEvent(new Event('change'));
    await expect.poll(misaligned).toBeLessThanOrEqual(1.5);
    expect(new DOMMatrix(inline.style.transform).a).toBeCloseTo(.5);
    await userEvent.keyboard('Turn me');
    element('[data-tool="crop"]').click();
    expect(layer.hidden).toBe(true);
    element('[data-orientation="right"]').click();
    element('[data-tool="annotate"]').click();
    canvas.focus();
    await userEvent.keyboard('{Enter}');
    expect(root.activeElement).toBe(inline);
    expect(inline.value).toBe('Turn me');
    const transform = new DOMMatrix(inline.style.transform);
    expect(transform.a).toBeCloseTo(0);
    expect(transform.b).toBeCloseTo(.5);
    expect(transform.c).toBeCloseTo(-.5);
    await userEvent.keyboard('{Backspace}{Enter}');
    expect(element<HTMLInputElement>('[data-text-content]').value).toBe('');
    await userEvent.keyboard('{Enter}');
    expect(root.activeElement).toBe(inline);
    await userEvent.keyboard('Recovered');
    await editor.loadImage(imageCanvas());
    expect(layer.hidden).toBe(true);
    expect(element('[data-count]').textContent).toBe('0');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });

  it('edits text live as one undo step, cancels drafts, and exports pending text with its size and color', async () => {
    let exported: Blob | undefined;
    const { editor, root, element } = fixture({ onExport: result => { exported = result.blob; } }, 1100);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    element('[data-text]').click();
    const content = element<HTMLInputElement>('[data-text-content]');
    const size = element<HTMLInputElement>('[data-text-size]');
    const color = element<HTMLInputElement>('[data-text-color]');
    expect(root.activeElement).toBe(element('[data-inline-text]'));
    expect(content.value).toBe('Your text');
    await userEvent.keyboard('My caption');
    expect(content.value).toBe('My caption');
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    await userEvent.keyboard('{Enter}');
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');
    element('[data-redo]').click();
    expect(content.value).toBe('My caption');
    content.focus();
    content.select();
    await userEvent.keyboard('Discarded');
    await userEvent.keyboard('{Escape}');
    expect(content.value).toBe('My caption');
    content.blur();
    size.focus();
    size.value = '48';
    size.dispatchEvent(new Event('input'));
    size.dispatchEvent(new Event('change'));
    openColor(color);
    color.focus();
    color.value = '#efbd7f';
    color.dispatchEvent(new Event('input'));
    color.dispatchEvent(new Event('change'));
    element('[data-undo]').click();
    expect(color.value).toBe('#ffffff');
    element('[data-redo]').click();
    expect(color.value).toBe('#efbd7f');
    // Done must flush a live draft even when invoked without a native blur.
    const preview = element<HTMLCanvasElement>('[data-preview]');
    preview.focus();
    await userEvent.keyboard('{Enter}');
    const inline = element<HTMLInputElement>('[data-inline-text]');
    inline.value = 'Final caption';
    inline.dispatchEvent(new Event('input'));
    const countCaptionPixels = (canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let offset = 0; offset < data.length; offset += 4) {
        if (data[offset]! > 220 && data[offset + 1]! > 175 && data[offset + 2]! < 145) count++;
      }
      return count;
    };
    await expect.poll(() => countCaptionPixels(preview)).toBeGreaterThan(30);
    element('[data-export]').click();
    await expect.poll(() => exported).toBeInstanceOf(Blob);
    const image = await createImageBitmap(exported!);
    try {
      const result = document.createElement('canvas');
      result.width = image.width;
      result.height = image.height;
      result.getContext('2d')!.drawImage(image, 0, 0);
      expect(countCaptionPixels(result)).toBeGreaterThan(30);
    } finally {
      image.close();
    }
    element('[data-undo]').click();
    expect(content.value).toBe('My caption');
    expect(size.valueAsNumber).toBe(48);
    element('[data-delete]').click();
    expect(element('[data-count]').textContent).toBe('0');
    expect(element('[data-text-controls]').hidden).toBe(true);
    element('[data-undo]').click();
    expect(element('[data-count]').textContent).toBe('1');
  });

  it('commits focused text before a native canvas drag and restores that drag with one undo', async () => {
    const { editor, root, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    element('[data-text]').click();
    const content = element<HTMLInputElement>('[data-text-content]');
    content.focus();
    content.value = 'Drag me';
    content.dispatchEvent(new Event('input'));
    const outline = root.querySelector<SVGGraphicsElement>('[data-outline]')!;
    await expect.poll(() => outline.getBoundingClientRect().width).toBeGreaterThan(0);
    const bounds = outline.getBoundingClientRect();
    const canvas = element('[data-preview]').getBoundingClientRect();
    const x = bounds.left + bounds.width / 2 - canvas.left;
    const y = bounds.top + bounds.height / 2 - canvas.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x + 30, y + 12);
    await commands.uiPointer('up', x + 30, y + 12);
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(bounds.left + 30);
    expect(content.value).toBe('Drag me');
    expect(root.querySelector('[data-resize-handles]')!.getAttribute('visibility')).toBe('hidden');
    element('[data-undo]').click();
    await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(bounds.left);
    expect(content.value).toBe('Drag me');
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');
  });

  it('preserves entered values and scene selection when controls change without a native blur', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element, 400, 280);
    const annotations = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const rectangleId = annotations.selectedId;
    element('[data-text]').click();
    const textId = annotations.selectedId;
    const content = element<HTMLInputElement>('[data-text-content]');
    const size = element<HTMLInputElement>('[data-text-size]');
    const initialSize = size.value;

    content.value = 'Keep this caption';
    content.dispatchEvent(new Event('input'));
    // Accessibility controls can send an input/change before focus leaves text.
    size.value = '48';
    size.dispatchEvent(new Event('input'));
    size.dispatchEvent(new Event('change'));
    expect(size.valueAsNumber).toBe(48);
    expect(content.value).toBe('Keep this caption');
    element('[data-undo]').click();
    expect(size.value).toBe(initialSize);
    expect(content.value).toBe('Keep this caption');
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');

    content.value = 'Pending caption';
    content.dispatchEvent(new Event('input'));
    annotations.select(rectangleId);
    expect(annotations.selectedId).toBe(rectangleId);
    expect(element('[data-text-controls]').hidden).toBe(true);
    annotations.select(textId);
    expect(content.value).toBe('Pending caption');
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');
  });

  it('keeps compact text controls usable, rejects invalid size drafts, and clears them on image replacement', async () => {
    const { editor, element } = fixture(undefined, 360);
    await editor.loadImage(imageCanvas(400, 280));
    element('[data-tool="annotate"]').click();
    element('[data-text]').click();
    const panel = element('[data-panel="annotate"]').getBoundingClientRect();
    for (const field of element('[data-text-controls]').querySelectorAll('[data-text-content], [data-text-size], [data-color-trigger]')) {
      const bounds = field.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThan(20);
      expect(bounds.left).toBeGreaterThanOrEqual(panel.left);
      expect(bounds.right).toBeLessThanOrEqual(panel.right);
      expect(bounds.bottom).toBeLessThan(element('.tool-rail').getBoundingClientRect().top);
    }
    const size = element<HTMLInputElement>('[data-text-size]');
    const original = size.value;
    size.focus();
    size.value = '0';
    size.dispatchEvent(new Event('input'));
    size.dispatchEvent(new Event('change'));
    expect(size.value).toBe(original);
    expect(element('[data-message]').textContent).toContain('at least 1');
    size.value = '1e308';
    size.dispatchEvent(new Event('input'));
    size.dispatchEvent(new Event('change'));
    expect(size.value).toBe(original);
    expect(element('[data-message]').getAttribute('data-kind')).toBe('error');
    const content = element<HTMLInputElement>('[data-text-content]');
    content.focus();
    content.value = '';
    content.dispatchEvent(new Event('input'));
    expect(content.value).toBe('');
    element('[data-tool="finetune"]').click();
    element('[data-tool="annotate"]').click();
    expect(content.value).toBe('');
    element('[data-undo]').click();
    expect(content.value).toBe('Your text');
    content.value = 'Uncommitted';
    content.dispatchEvent(new Event('input'));
    await editor.loadImage(imageCanvas());
    element('[data-tool="annotate"]').click();
    expect(element('[data-text-controls]').hidden).toBe(true);
    expect(element('[data-count]').textContent).toBe('0');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });

  it('lays out the stage option with tools on the left and controls in a strip under the image', async () => {
    expect(() => fixture({ onExport() {}, layout: 'dock' as never }, 1100)).toThrow(TypeError);
    const { editor, element, host } = fixture({ onExport() {}, layout: 'stage' }, 1100);
    expect(host.dataset.layout).toBe('stage');
    await editor.loadImage(imageCanvas(100, 80));
    const stage = element('[data-stage]');
    const bounds = stage.getBoundingClientRect().toJSON();
    const tools = element('.tool-rail').getBoundingClientRect();
    const dock = element('.tool-dock').getBoundingClientRect();
    expect(tools.right).toBeLessThanOrEqual(stage.getBoundingClientRect().left);
    expect(dock.top).toBeGreaterThanOrEqual(stage.getBoundingClientRect().bottom);
    const buttons = [...element('.tool-rail').querySelectorAll('button')].map(button => button.getBoundingClientRect());
    for (const [index, rect] of buttons.entries()) if (index) expect(rect.top).toBeGreaterThanOrEqual(buttons[index - 1]!.bottom);
    for (const tool of ['crop', 'finetune', 'filter', 'background', 'annotate', 'resize']) {
      element(`[data-tool="${tool}"]`).click();
      // Switching tools never resizes the image, and every control stays within the strip's width.
      expect(stage.getBoundingClientRect().toJSON()).toEqual(bounds);
      for (const control of element(`[data-panel="${tool}"]`).querySelectorAll<HTMLElement>('input, select, button')) {
        const rect = control.getBoundingClientRect();
        // The looks scroll within their strip, which is checked below.
        if (control.closest('[hidden], details, .look-strip') || rect.width === 0) continue;
        expect(rect.left, tool).toBeGreaterThanOrEqual(dock.left - 0.5);
        expect(rect.right, tool).toBeLessThanOrEqual(dock.right + 0.5);
      }
    }
    element('[data-tool="filter"]').click();
    expect(element('[data-panel="filter"] .look-strip').getBoundingClientRect().right).toBeLessThanOrEqual(dock.right + 0.5);
    element('[data-tool="finetune"]').click();
    expect(element('[data-brightness-slider]').getBoundingClientRect().top).toBeGreaterThanOrEqual(dock.top);
    element('[data-tool="crop"]').click();
    expect(element('.crop-panel .geometry-tools').getBoundingClientRect().height).toBeGreaterThan(0);
    expect(element('.crop-fields').getBoundingClientRect().height).toBe(0);
    // With a shape selected, its style shares the strip and the drawing tools stay clickable.
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    expect(element('[data-count]').textContent).toBe('1');
    const rectangle = element<HTMLButtonElement>('[data-rectangle]');
    expect(rectangle.getBoundingClientRect().top).toBeGreaterThanOrEqual(dock.top);
    await userEvent.click(rectangle);
    expect(rectangle.getAttribute('aria-pressed')).toBe('true');
  });

  it.each([[900, 'panel'], [1000, 'panel'], [1200, 'panel'], [1440, 'panel'], [900, 'stage'], [850, 'panel']] as const)('keeps the image name and size out of the history buttons at %spx (%s)', async (width, layout) => {
    const { editor, element } = fixture({ onExport() {}, layout }, width);
    await editor.loadImage(imageCanvas(2000, 1273), 'a-long-photo-name-straight-from-the-camera.jpg');
    const history = element('.history-tools').getBoundingClientRect();
    expect(element('[data-compare]').getBoundingClientRect().right).toBeLessThan(history.left);
    // The name shortens first; with no room for the whole size, both hide instead of overlapping.
    const info = element('[data-image-info]').getBoundingClientRect();
    const dims = element('[data-image-dims]').getBoundingClientRect();
    expect(info.right).toBeLessThanOrEqual(history.left);
    if (dims.width > 0) expect(dims.right).toBeLessThanOrEqual(info.right + 0.5);
    if (width >= 1200) expect(dims.width).toBeGreaterThan(0);
  });

  it('shows the active tool on cards in a desktop panel beside the image, under the tool tabs', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas());
    const stage = element('[data-stage]');
    const bounds = stage.getBoundingClientRect().toJSON();
    const tools = element('.tool-rail').getBoundingClientRect();
    const dock = element('.tool-dock').getBoundingClientRect();
    // Below the top bar: the image on the left; on the right, the tool tabs above the active tool's cards,
    // both ending at Done's right edge.
    expect(tools.top).toBeGreaterThanOrEqual(element('.toolbar').getBoundingClientRect().bottom);
    expect(tools.left).toBeGreaterThan(stage.getBoundingClientRect().right);
    expect(dock.top).toBeGreaterThanOrEqual(tools.bottom);
    expect(element('[data-export]').getBoundingClientRect().right).toBeCloseTo(tools.right, 0);
    // Revert stays beside Open in the top bar, as in narrower layouts.
    const revert = element('[data-revert]').getBoundingClientRect();
    const open = element('.open-button').getBoundingClientRect();
    expect(revert.left).toBeGreaterThan(open.right);
    expect(revert.top + revert.height / 2).toBeCloseTo(open.top + open.height / 2);
    const tabs = [...element('.tool-rail').querySelectorAll('button')];
    for (const button of tabs) {
      const rect = button.getBoundingClientRect();
      expect(rect.top).toBeCloseTo(tabs[0]!.getBoundingClientRect().top, 0);
      expect(rect.left).toBeGreaterThanOrEqual(tools.left);
      expect(rect.right).toBeLessThanOrEqual(tools.right);
      expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
    }
    for (const tool of ['crop', 'annotate', 'resize', 'finetune', 'filter', 'background']) {
      element(`[data-tool="${tool}"]`).click();
      const panel = element(`[data-panel="${tool}"]`);
      // Switching tools never resizes the image, and every control shows inside the panel.
      expect(stage.getBoundingClientRect().toJSON()).toEqual(bounds);
      const panelBounds = panel.getBoundingClientRect();
      for (const control of panel.querySelectorAll<HTMLElement>('input, select, button')) {
        if (control.closest('[hidden], details') || control.getBoundingClientRect().width === 0) continue;
        const rect = control.getBoundingClientRect();
        expect(rect.left, `${tool} control`).toBeGreaterThanOrEqual(panelBounds.left - 0.5);
        expect(rect.right, `${tool} control`).toBeLessThanOrEqual(panelBounds.right + 0.5);
      }
    }
    // Hover and focus leave the cards where they are (the rails' slide-out states once moved them).
    for (const [tool, selector] of [['resize', '[data-output-width]'], ['filter', '[data-strength-slider]'], ['crop', '[data-crop-field="width"]']]) {
      element(`[data-tool="${tool}"]`).click();
      const field = element(selector!);
      const top = field.getBoundingClientRect().top;
      await userEvent.hover(field);
      field.focus();
      await new Promise(resolve => setTimeout(resolve, 250));
      expect(field.getBoundingClientRect().top, tool).toBeCloseTo(top, 0);
    }
    // Finetune shows all four sliders at once.
    element('[data-tool="finetune"]').click();
    for (const key of ['brightness', 'contrast', 'saturation', 'exposure']) {
      expect(element(`[data-${key}-slider]`).getBoundingClientRect().height, key).toBeGreaterThan(0);
    }
    // Crop's rotate and flip sit in the panel, in a card below the ratios and fields.
    element('[data-tool="crop"]').click();
    const cropCard = element('[data-crop-controls]').getBoundingClientRect();
    const geometry = element('.crop-panel .geometry-tools').getBoundingClientRect();
    expect(geometry.top).toBeGreaterThanOrEqual(cropCard.bottom);
    expect([geometry.left, geometry.right]).toEqual([cropCard.left, cropCard.right]);
    for (const action of ['left', 'right', 'horizontal', 'vertical']) {
      const button = element(`.crop-panel [data-orientation="${action}"]`).getBoundingClientRect();
      expect(button.width, action).toBeGreaterThan(0);
      expect(button.left, action).toBeGreaterThanOrEqual(dock.left);
      expect(button.right, action).toBeLessThanOrEqual(dock.right);
    }
    element('[data-tool="annotate"]').click();
    await drawRectangle(element, 24, 16);
    expect(element('[data-count]').textContent).toBe('1');
    element('[data-tool="resize"]').click();
    const width = element<HTMLInputElement>('[data-output-width]');
    width.value = '30'; width.dispatchEvent(new Event('input')); width.dispatchEvent(new Event('change'));
    expect(element<HTMLInputElement>('[data-output-height]').valueAsNumber).toBe(20);
    element('[data-undo]').click();
    expect(width.valueAsNumber).toBe(24);
    expect(element('[data-count]').textContent).toBe('1');
  });

  it('keeps one-pixel image detail sharp while a native brightness drag is still held', async () => {
    const { editor, element } = fixture(undefined, 1100);
    const source = imageCanvas(1024, 512);
    const sourceContext = source.getContext('2d')!;
    sourceContext.fillStyle = 'black'; sourceContext.fillRect(0, 0, 1024, 512);
    sourceContext.fillStyle = 'white';
    for (let x = 1; x < 1024; x += 2) sourceContext.fillRect(x, 0, 1, 512);
    sourceContext.fillStyle = '#808080'; sourceContext.fillRect(0, 240, 1024, 32);
    await editor.loadImage(source);
    element('[data-tool="finetune"]').click();
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    zoom.value = '1'; zoom.dispatchEvent(new Event('change'));
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const pixels = canvas.getContext('2d')!;
    const gray = () => pixels.getImageData(10, Math.floor(canvas.height / 2), 1, 1).data[0]!;
    const detail = () => {
      const pair = pixels.getImageData(100, Math.floor(canvas.height / 2) - 40, 2, 1).data;
      return Math.abs(pair[0]! - pair[4]!);
    };
    await expect.poll(gray).toBe(128);
    const bounds = element('[data-brightness-slider]').getBoundingClientRect(); const preview = canvas.getBoundingClientRect();
    const y = bounds.top - preview.top + bounds.height / 2;
    await commands.uiPointer('down', bounds.left - preview.left + bounds.width / 2, y);
    await commands.uiPointer('move', bounds.left - preview.left + bounds.width * 0.75, y);
    await expect.poll(gray).toBeGreaterThan(128); // Wait for the adjusted frame, not the old sharp frame.
    expect(canvas.style.pointerEvents).toBe('none');
    expect(detail()).toBeGreaterThan(240);
    await commands.uiPointer('up', bounds.left - preview.left + bounds.width * 0.75, y);
    await expect.poll(() => canvas.style.pointerEvents).toBe('');
    expect(detail()).toBeGreaterThan(240);
    element('[data-undo]').click();
    await expect.poll(gray).toBe(128);
  });

  it('edits exposure in signed stops, groups input, cancels, resets to zero, and exports the active value', async () => {
    const results: ImageEditorExport[] = [];
    const { editor, element } = fixture({ onExport(result) { results.push(result); } }, 360);
    await editor.loadImage(imageCanvas());
    element('[data-exposure]').click();
    const slider = element<HTMLInputElement>('[data-exposure-slider]');
    expect([slider.min, slider.max, slider.value]).toEqual(['-200', '200', '0']);
    const input = (value: string) => { slider.value = value; slider.dispatchEvent(new Event('input')); };
    input('-50'); input('-100');
    expect(element('[data-exposure-value]').textContent).toBe('-1.00 EV');
    expect(slider.getAttribute('aria-valuetext')).toBe('-1.00 EV exposure');
    slider.dispatchEvent(new Event('change'));
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(0);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    element('[data-redo]').click();
    input('100'); escape(slider);
    expect(slider.valueAsNumber).toBe(-100);
    element('[data-reset-exposure]').click();
    expect(slider.valueAsNumber).toBe(0);
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(-100);
    // Done commits a draft and renders it from the source, without an Apply step.
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    input('50');
    expect(element('[data-exposure-value]').textContent).toBe('+0.50 EV');
    element('[data-export]').click();
    await expect.poll(() => results.length).toBe(1);
    const bitmap = await createImageBitmap(results[0]!.blob);
    try {
      const target = imageCanvas(); target.getContext('2d')!.drawImage(bitmap, 0, 0);
      expect(Array.from(target.getContext('2d')!.getImageData(0, 0, 1, 1).data)).toEqual([94, 140, 187, 255]);
    } finally { bitmap.close(); }
    expect(slider.valueAsNumber).toBe(50);
    expect(element<HTMLInputElement>('[data-brightness-slider]').valueAsNumber).toBe(100);
  });

  it('keeps zoom steps in the requested direction when Fit is below the preset range', async () => {
    const { editor, element } = fixture();
    // Tall enough that Fit stays below the 25% preset in the editor's minimum height.
    await editor.loadImage(imageCanvas(100, 3000));
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    const zoomOut = element<HTMLButtonElement>('[data-zoom-step="-1"]');
    const zoomIn = element<HTMLButtonElement>('[data-zoom-step="1"]');
    expect(zoom.value).toBe('fit');
    expect(zoomOut.disabled).toBe(true);
    zoomIn.click();
    expect(zoom.value).toBe('0.25');
    expect(zoomOut.disabled).toBe(true);
    zoom.value = '4'; zoom.dispatchEvent(new Event('change'));
    expect(zoomIn.disabled).toBe(true);
    zoomOut.click();
    expect(zoom.value).toBe('3');
    expect(zoomIn.disabled).toBe(false);
    expect(element('[data-image-info]').textContent).toContain('100 × 3000');
  });

  it('keeps edits when switching contextual tools and commits pending sliders without confirmation', async () => {
    const { editor, element } = fixture();
    await editor.loadImage(imageCanvas(100, 80));
    // A new image starts in Crop, with its frame ready to drag.
    expect(element('[data-tool="crop"]').getAttribute('aria-pressed')).toBe('true');
    expect(element('[data-panel="crop"]').hidden).toBe(false);
    expect(element('[data-crop-controls]').hidden).toBe(false);
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    element('[data-tool="resize"]').click();
    expect(element('[data-panel="crop"]').hidden).toBe(true);
    const width = element<HTMLInputElement>('[data-output-width]');
    width.value = '96'; width.dispatchEvent(new Event('input'));
    element('[data-tool="annotate"]').click();
    await drawRectangle(element, 96, 77);
    expect(element('[data-count]').textContent).toBe('1');
    element('[data-tool="resize"]').click();
    expect(width.valueAsNumber).toBe(96);
    element('[data-tool="finetune"]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    slider.value = '150'; slider.dispatchEvent(new Event('input'));
    expect(element('[data-brightness-value]').textContent).toBe('+50');
    expect(slider.getAttribute('aria-valuetext')).toBe('+50 brightness');
    expect(element<HTMLButtonElement>('[data-tool="annotate"]').disabled).toBe(false);
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    element('[data-tool="annotate"]').click();
    expect(slider.valueAsNumber).toBe(150);
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(100);
    expect(element<HTMLButtonElement>('[data-tool="annotate"]').disabled).toBe(false);
    element('[data-zoom-step="1"]').click();
    expect(element<HTMLSelectElement>('[data-zoom]').value).toBe('1.5');
    element('[data-zoom-step="-1"]').click();
    expect(element<HTMLSelectElement>('[data-zoom]').value).toBe('1');
    expect(element('[data-image-info]').textContent).toContain('96 × 77');
  });

  it('isolates styles, layout, history, and teardown between instances while preserving host content', async () => {
    const style = document.createElement('style');
    style.textContent = 'button { font-size: 37px !important; background: rgb(255, 0, 255) !important; }';
    document.head.append(style);
    cleanup.push(() => style.remove());
    const first = fixture(undefined, 480);
    const second = fixture();
    expect(first.container.contains(first.sibling)).toBe(true);
    expect(first.element<HTMLButtonElement>('[data-export]').disabled).toBe(true);
    expect(getComputedStyle(first.sibling).fontSize).toBe('37px');
    expect(getComputedStyle(first.element('[data-export]')).fontSize).not.toBe('37px');
    expect(first.element('.tool-rail').getBoundingClientRect().top).toBeGreaterThanOrEqual(first.element('.tool-dock').getBoundingClientRect().bottom);
    expect(second.element('.tool-rail').getBoundingClientRect().left).toBeGreaterThan(second.element('[data-stage]').getBoundingClientRect().right);
    await first.editor.loadImage(await imageFile('first.png'));
    await second.editor.loadImage(imageCanvas(16, 32), 'second.png');
    first.element('[data-text]').click();
    expect(first.element('[data-count]').textContent).toBe('1');
    expect(second.element('[data-count]').textContent).toBe('0');
    expect(second.element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    const panelId = first.element('[data-brightness]').getAttribute('aria-controls')!;
    expect(first.root.getElementById(panelId)).toBe(first.element('[data-brightness-controls]'));
    first.editor.destroy(); first.editor.destroy();
    expect(first.container.children.length).toBe(1);
    expect(first.container.firstElementChild).toBe(first.sibling);
    expect(first.host.isConnected).toBe(false);
    second.element('[data-orientation="right"]').click();
    expect(second.element('[data-image-info]').textContent).toContain('second.png · 32 × 16');
    await expect(first.editor.loadImage(await imageFile())).rejects.toThrow('destroyed');
  });

  it('limits Escape to the editor that owns the unfinished slider gesture', async () => {
    const first = fixture(); const second = fixture();
    await first.editor.loadImage(await imageFile());
    await second.editor.loadImage(await imageFile());
    for (const instance of [first, second]) {
      instance.element('[data-tool="finetune"]').click();
      const slider = instance.element<HTMLInputElement>('[data-brightness-slider]');
      slider.value = '150'; slider.dispatchEvent(new Event('input'));
    }
    escape(second.element('[data-brightness-slider]'));
    expect(second.element<HTMLInputElement>('[data-brightness-slider]').valueAsNumber).toBe(100);
    expect(first.element<HTMLInputElement>('[data-brightness-slider]').valueAsNumber).toBe(150);
    first.element('[data-brightness-slider]').dispatchEvent(new Event('change'));
    expect(first.element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    expect(second.element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });

  it('groups held keyboard input into one undo step and restores a canceled gesture', async () => {
    const { editor, element } = fixture();
    await editor.loadImage(imageCanvas());
    element('[data-tool="finetune"]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    const input = (value: string) => { slider.value = value; slider.dispatchEvent(new Event('input')); };
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    input('125'); slider.dispatchEvent(new Event('change'));
    input('150'); slider.dispatchEvent(new Event('change'));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(100);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    element('[data-redo]').click();
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    input('120');
    escape(slider);
    expect(slider.valueAsNumber).toBe(150);
    input('119'); // A canceled held key must not start another transaction.
    expect(slider.valueAsNumber).toBe(150);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    input('140');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(150);
  });

  it('commits one native slider drag and keeps Escape cancellation until the pointer is released', async () => {
    const { editor, element } = fixture();
    await editor.loadImage(imageCanvas());
    element('[data-tool="finetune"]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    const track = slider.getBoundingClientRect();
    const canvas = element('[data-preview]').getBoundingClientRect();
    const x = (fraction: number) => track.left - canvas.left + track.width * fraction;
    const y = track.top - canvas.top + track.height / 2;
    await commands.uiPointer('down', x(.5), y);
    await commands.uiPointer('move', x(.65), y);
    await commands.uiPointer('move', x(.75), y);
    await commands.uiPointer('up', x(.8), y);
    const changed = slider.valueAsNumber;
    expect(changed).toBeGreaterThan(150);
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(100);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    element('[data-redo]').click();
    await commands.uiPointer('down', x(.8), y);
    await commands.uiPointer('move', x(.3), y);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('move', x(.2), y);
    expect(slider.valueAsNumber).toBe(changed);
    await commands.uiPointer('up', x(.2), y);
    element('[data-undo]').click();
    expect(slider.valueAsNumber).toBe(100);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });

  it.each([360, 1100])('applies filter looks as undo steps, keeps strength across looks, and draws look thumbnails at %spx', async width => {
    const { editor, element, root } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(100, 80));
    const looks = [...root.querySelectorAll<HTMLButtonElement>('[data-look]')];
    expect(looks.map(look => look.dataset.look)).toEqual(['original', 'vivid', 'warm', 'cool', 'fade', 'film', 'mono', 'noir', 'dramatic']);
    element('[data-tool="filter"]').click();
    expect(element('[data-panel="filter"]').hidden).toBe(false);
    const slider = element<HTMLInputElement>('[data-strength-slider]');
    const undo = element<HTMLButtonElement>('[data-undo]');
    const pressed = () => looks.filter(look => look.getAttribute('aria-pressed') === 'true').map(look => look.dataset.look);
    expect(pressed()).toEqual(['original']);
    // Without a look there is no strength to show.
    const noStrength = () => [slider.disabled, slider.valueAsNumber, element('[data-strength-value]').textContent,
      slider.getAttribute('aria-valuetext')];
    expect(noStrength()).toEqual([true, 0, '—', 'No look applied']);
    // Each thumbnail shows its full look on the image as it stands.
    const centre = (look: string) => Array.from(
      element<HTMLCanvasElement>(`[data-look="${look}"] canvas`).getContext('2d')!.getImageData(64, 44, 1, 1).data);
    await new Promise(resolve => setTimeout(resolve, 600));
    await expect.poll(() => centre('original')).toEqual([80, 120, 160, 255]);
    const [r, g, b] = centre('mono');
    expect([g, b]).toEqual([r, r]);
    expect(centre('warm')[0]).toBeGreaterThan(centre('cool')[0]!);

    element('[data-look="film"]').click();
    expect(pressed()).toEqual(['film']);
    expect([slider.disabled, slider.valueAsNumber]).toEqual([false, 100]);
    commitValue(slider, '40');
    expect(element('[data-strength-value]').textContent).toBe('40%');
    expect(slider.getAttribute('aria-valuetext')).toBe('40% strength');
    // Held keys make one step, and Escape restores the value before the gesture.
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    commitValue(slider, '39'); commitValue(slider, '30');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    previewValue(slider, '60');
    escape(slider);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(slider.valueAsNumber).toBe(30);
    // Another look keeps the strength, so looks compare like with like.
    element('[data-look="mono"]').click();
    expect([pressed(), slider.valueAsNumber]).toEqual([['mono'], 30]);
    element('[data-look="original"]').click();
    expect([pressed(), noStrength()]).toEqual([['original'], [true, 0, '—', 'No look applied']]);
    undo.click();
    expect([pressed(), slider.valueAsNumber]).toEqual([['mono'], 30]);
    undo.click();
    expect([pressed(), slider.valueAsNumber]).toEqual([['film'], 30]);
    undo.click();
    expect(slider.valueAsNumber).toBe(40);
    undo.click();
    expect(slider.valueAsNumber).toBe(100);
    undo.click();
    expect([pressed(), undo.disabled]).toEqual([['original'], true]);

    // Thumbnails follow Finetune edits made elsewhere.
    element('[data-tool="finetune"]').click();
    commitValue(element<HTMLInputElement>('[data-brightness-slider]'), '150');
    element('[data-tool="filter"]').click();
    await expect.poll(() => centre('original')[0]).toBeGreaterThan(80);
    // A look at 0% shows nothing, so the next look starts at full strength.
    element('[data-look="film"]').click();
    commitValue(slider, '0');
    element('[data-look="noir"]').click();
    expect([pressed(), slider.valueAsNumber]).toEqual([['noir'], 100]);
  });

  it('draws the filter thumbnails again after a failed pass', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    // The last look fails to draw, after the others have drawn.
    const last = element<HTMLCanvasElement>('[data-look="dramatic"] canvas');
    last.width = 0;
    element('[data-tool="filter"]').click();
    await expect.poll(() => element('[data-message]').dataset.kind).toBe('error');
    last.width = 128;
    element('[data-tool="crop"]').click();
    element('[data-tool="filter"]').click();
    await expect.poll(() => last.getContext('2d')!.getImageData(64, 44, 1, 1).data[3]).toBe(255);
  });

  it.each([360, 1100])('places the image on a background with undoable padding, corners, and shadow at %spx', async width => {
    const exported: ImageEditorExport[] = [];
    const { editor, element, root } = fixture({ onExport: result => { exported.push(result); } }, width);
    await editor.loadImage(imageCanvas(100, 80), 'photo.png');
    element('[data-tool="background"]').click();
    const slider = (name: string) => element<HTMLInputElement>(`[data-background-${name}-slider]`);
    const pressed = () => [...root.querySelectorAll<HTMLButtonElement>('[data-background]')]
      .filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.background);
    const dims = () => element('[data-image-dims]').textContent;
    expect([pressed(), slider('padding').disabled, slider('padding').getAttribute('aria-valuetext')]).toEqual([['none'], true, 'No background']);

    element('[data-background="cobalt"]').click();
    expect([pressed(), dims()]).toEqual([['cobalt'], ' · 116 × 96']);
    expect(['padding', 'corners', 'shadow'].map(name => slider(name).valueAsNumber)).toEqual([10, 2, 50]);
    commitValue(slider('padding'), '25');
    expect([dims(), slider('padding').getAttribute('aria-valuetext')]).toEqual([' · 140 × 120', '25% padding']);
    // Escape restores the padding and the size it gave the output.
    slider('padding').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    previewValue(slider('padding'), '50');
    expect(dims()).toBe(' · 180 × 160');
    escape(slider('padding'));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect([dims(), slider('padding').valueAsNumber]).toEqual([' · 140 × 120', 25]);
    // Another background keeps the settings.
    element('[data-background="paper"]').click();
    expect([pressed(), slider('padding').valueAsNumber]).toEqual([['paper'], 25]);
    // Crop shows and crops the image itself; the background goes back around the result.
    element('[data-tool="crop"]').click();
    expect(element<HTMLInputElement>('[data-crop-field="width"]').value).toBe('100');
    commitValue(element<HTMLInputElement>('[data-crop-field="width"]'), '80');
    expect(dims()).toBe(' · 120 × 120');
    element('[data-export]').click();
    await expect.poll(() => exported.length).toBe(1);
    const png = await createImageBitmap(exported[0]!.blob);
    expect([png.width, png.height]).toEqual([120, 120]);
    png.close();
    const undo = element('[data-undo]');
    for (const size of ['140 × 120', '140 × 120', '116 × 96', '100 × 80']) {
      undo.click();
      expect(dims()).toBe(` · ${size}`);
    }
    expect(pressed()).toEqual(['none']);
  });

  it.each([320, 360, 700])('fits six tools and scrolls the filter looks inside a %spx editor', async width => {
    const { editor, element, host } = fixture(undefined, width);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="filter"]').click();
    element('[data-look="dramatic"]').click();
    const workbench = element('.workbench');
    expect(workbench.scrollWidth).toBeLessThanOrEqual(workbench.clientWidth);
    expect(host.getBoundingClientRect().width).toBeLessThanOrEqual(width);
    const rail = element('.tool-rail').getBoundingClientRect();
    const buttons = [...element('.tool-rail').querySelectorAll('button')];
    expect(buttons.map(button => button.dataset.tool)).toEqual(['crop', 'finetune', 'filter', 'background', 'annotate', 'resize']);
    for (const button of buttons) {
      const rect = button.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(rail.left);
      expect(rect.right).toBeLessThanOrEqual(rail.right);
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
      expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
    }
    // The looks strip scrolls within the dock rather than widening the editor.
    const strip = element('[data-panel="filter"] .look-strip');
    expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth);
    expect(strip.getBoundingClientRect().right).toBeLessThanOrEqual(element('.tool-dock').getBoundingClientRect().right);
    const slider = element('[data-strength-slider]').getBoundingClientRect();
    expect(slider.width).toBeGreaterThan(100);
  });

  it('commits size fields on Enter, retains the locked ratio through rounding, and discards invalid text with Escape', async () => {
    const { editor, element } = fixture();
    await editor.loadImage(imageCanvas(120, 80));
    element('[data-tool="resize"]').click();
    const width = element<HTMLInputElement>('[data-output-width]');
    const enter = () => width.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const input = (value: string) => { width.value = value; width.dispatchEvent(new Event('input')); };
    input('1'); enter();
    expect(element('[data-image-info]').textContent).toContain('1 × 1');
    input('240'); enter();
    expect(element('[data-image-info]').textContent).toContain('240 × 160');
    input('0');
    element('[data-tool="annotate"]').click();
    expect(element('[data-panel="resize"]').hidden).toBe(false);
    escape(width);
    expect(width.valueAsNumber).toBe(240);
    element('[data-tool="annotate"]').click();
    element('[data-undo]').click();
    expect(element('[data-image-info]').textContent).toContain('1 × 1');
  });

  it.each([false, true])('cancels SVG gestures with Escape after focus started outside the editor (page prevents Escape: %s)', async pagePrevents => {
    if (pagePrevents) preventEscapeOnPage();
    const { editor, root, sibling, element, drawLine } = fixture();
    await editor.loadImage(imageCanvas(100, 80));
    await drawRectangle(element);
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const handle = root.querySelector<SVGEllipseElement>('[data-resize-corner="se"] ellipse:last-child')!;
    await expect.poll(() => handle.getBoundingClientRect().width).toBeGreaterThan(0);
    const originalLeft = handle.getBoundingClientRect().left;
    const position = (target: Element) => {
      const box = target.getBoundingClientRect(); const bounds = canvas.getBoundingClientRect();
      return { x: box.left + box.width / 2 - bounds.left, y: box.top + box.height / 2 - bounds.top };
    };
    sibling.focus();
    const start = position(handle);
    await commands.uiPointer('down', start.x, start.y);
    await commands.uiPointer('move', start.x + 12, start.y + 8);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    await expect.poll(() => handle.getBoundingClientRect().left).toBeCloseTo(originalLeft);

    await drawLine();
    const endpoint = root.querySelector('[data-line-endpoint="end"] ellipse:last-child')!;
    await expect.poll(() => endpoint.getBoundingClientRect().width).toBeGreaterThan(0);
    const originalEndpoint = endpoint.getBoundingClientRect().left;
    sibling.focus();
    const lineStart = position(endpoint);
    await commands.uiPointer('down', lineStart.x, lineStart.y);
    await commands.uiPointer('move', lineStart.x + 12, lineStart.y + 8);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    await expect.poll(() => endpoint.getBoundingClientRect().left).toBeCloseTo(originalEndpoint);
    expect(element('[data-message]').dataset.kind).not.toBe('error');

    element('[data-tool="crop"]').click();
    const corner = root.querySelector('[data-crop-corner="se"] ellipse:last-child')!;
    const cropStart = position(corner);
    sibling.focus();
    await commands.uiPointer('down', cropStart.x, cropStart.y);
    await commands.uiPointer('move', cropStart.x - 12, cropStart.y - 8);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(element('[data-crop-controls]').hidden).toBe(false);
    expect(element('[data-image-info]').textContent).toContain('100 × 80');
  });

  it('exports from Done in one click right after a desktop slider change', async () => {
    const results: ImageEditorExport[] = [];
    const { editor, element, root } = fixture({ onExport(result) { results.push(result); } }, 1100);
    await editor.loadImage(imageCanvas());
    element('[data-tool="finetune"]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(root.activeElement).toBe(slider);
    // Controls resync as the press moves focus; the click must still reach Done (WebKit once dropped it).
    await userEvent.click(element('[data-export]'));
    await expect.poll(() => results.length).toBe(1);
  });

  it('delivers an edited PNG and captured filename to the host, including asynchronous export handling', async () => {
    const results: ImageEditorExport[] = [];
    let finish: (() => void) | undefined;
    const { editor, element } = fixture({ onExport(result) {
      results.push(result);
      return new Promise<void>(resolve => { finish = resolve; });
    } });
    await editor.loadImage(await imageFile('portrait.png'));
    element('[data-orientation="right"]').click();
    element('[data-brightness]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    slider.value = '50'; slider.dispatchEvent(new Event('input'));
    element('[data-export]').click();
    await expect.poll(() => results.length).toBe(1);
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(true);
    const result = results[0]!;
    expect(result.filename).toBe('portrait-edited.png');
    expect(result.blob.type).toBe('image/png');
    const bitmap = await createImageBitmap(result.blob);
    try {
      expect([bitmap.width, bitmap.height]).toEqual([16, 24]);
      const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 24;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      expect(Array.from(context.getImageData(8, 12, 1, 1).data)).toEqual([64, 97, 130, 255]);
    } finally { bitmap.close(); }
    await editor.loadImage(await imageFile('replacement.png', 12, 8));
    finish!();
    await expect.poll(() => element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    expect(element('[data-image-info]').textContent).toContain('replacement.png · 12 × 8');
    expect(element('[data-message]').textContent).toContain('Opened replacement.png');
    expect(results).toHaveLength(1);
  });

  it.each([360, 1100])('applies a released crop at once, centers it on request with the image around it, and can widen it again at %spx', async width => {
    const { editor, element, root } = fixture(undefined, width);
    // A red left half and a blue right half show which part of the image the preview draws.
    const source = document.createElement('canvas'); source.width = 400; source.height = 200;
    const context = source.getContext('2d')!;
    context.fillStyle = 'rgb(200, 40, 40)'; context.fillRect(0, 0, 200, 200);
    context.fillStyle = 'rgb(40, 40, 200)'; context.fillRect(200, 0, 200, 200);
    await editor.loadImage(source);
    const info = () => element('[data-image-info]').textContent;
    const field = (key: string) => element<HTMLInputElement>(`[data-crop-field="${key}"]`);
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const stage = element('[data-stage]');
    const frame = root.querySelector('[data-crop-frame]')!;
    const local = (target: Element) => {
      const rect = target.getBoundingClientRect(); const box = canvas.getBoundingClientRect();
      return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
    };
    const offCentre = () => {
      const f = frame.getBoundingClientRect(); const s = stage.getBoundingClientRect();
      return Math.max(Math.abs(f.left + f.width / 2 - s.left - s.width / 2), Math.abs(f.top + f.height / 2 - s.top - s.height / 2));
    };
    // The preview pixel a few CSS pixels left of the frame.
    const leftOfFrame = () => {
      const f = frame.getBoundingClientRect(); const box = canvas.getBoundingClientRect();
      const x = Math.floor((f.left - 6 - box.left) * canvas.width / box.width);
      const y = Math.floor((f.top + f.height / 2 - box.top) * canvas.height / box.height);
      return Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data);
    };
    expect(info()).toContain('400 × 200');
    // Releasing the dragged corner applies the crop right away, as one undo step.
    const corner = local(root.querySelector('[data-crop-corner="nw"] ellipse:last-child')!);
    const scale = frame.getBoundingClientRect().width / 400;
    await commands.uiPointer('down', corner.x, corner.y);
    await commands.uiPointer('move', corner.x + 100 * scale, corner.y);
    await commands.uiPointer('up', corner.x + 200 * scale, corner.y);
    const cropped = field('width').valueAsNumber;
    expect(Math.abs(cropped - 200)).toBeLessThanOrEqual(1);
    expect(info()).toContain(`${cropped} × 200`);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    // The view stays put; a button at the frame's center offers to center it.
    const center = element<HTMLButtonElement>('[data-crop-center]');
    expect(offCentre()).toBeGreaterThan(10);
    expect(center.hidden).toBe(false);
    const button = center.getBoundingClientRect(); const placedFrame = frame.getBoundingClientRect();
    expect(button.left + button.width / 2).toBeCloseTo(placedFrame.left + placedFrame.width / 2, 0);
    expect(button.top + button.height / 2).toBeCloseTo(placedFrame.top + placedFrame.height / 2, 0);
    center.click();
    expect(center.hidden).toBe(true);
    await expect.poll(offCentre).toBeLessThan(0.25);
    // The rest of the image stays drawn around the centered crop.
    await expect.poll(() => { const [r, , b] = leftOfFrame(); return r! > 150 && b! < 80; }).toBe(true);
    // Leaving Crop shows only the cropped image, in the same place.
    const placed = frame.getBoundingClientRect().toJSON();
    element('[data-tool="finetune"]').click();
    await expect.poll(() => leftOfFrame()[0]! < 150).toBe(true);
    element('[data-tool="crop"]').click();
    const back = frame.getBoundingClientRect();
    for (const key of ['left', 'top', 'width', 'height'] as const) expect(back[key]).toBeCloseTo(placed[key], 0);
    // Back in Crop, the whole image is there to widen the crop again.
    expect(field('width').max).toBe(String(400 - field('x').valueAsNumber));
    commitValue(field('x'), '0');
    commitValue(field('width'), '400');
    expect(info()).toContain('400 × 200');
    // Enter centers it too, outside form controls.
    expect(center.hidden).toBe(false);
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(center.hidden).toBe(true);
    await expect.poll(offCentre).toBeLessThan(0.25);
    element('[data-undo]').click();
    element('[data-undo]').click();
    expect(info()).toContain(`${cropped} × 200`);
    element('[data-undo]').click();
    expect(info()).toContain('400 × 200');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });

  it('starts a full-image crop where X and Y say and reports values limited by the image edge', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    const field = (key: string) => element<HTMLInputElement>(`[data-crop-field="${key}"]`);
    const values = () => ['x', 'y', 'width', 'height'].map(key => field(key).valueAsNumber);
    // The frame covers the whole image, so it shrinks to start at X and Y rather than snapping back.
    commitValue(field('x'), '10');
    commitValue(field('y'), '5');
    expect(values()).toEqual([10, 5, 90, 75]);
    expect(element('[data-image-info]').textContent).toContain('90 × 75');
    // Past the edge, the field keeps the largest value that fits and says why.
    commitValue(field('width'), '500');
    expect(values()).toEqual([10, 5, 90, 75]);
    expect(element('[data-message]').textContent).toBe("Crop width limited to 90 by the image's edge.");
  });

  it('exports the current crop directly from Done, with each crop field edit its own undo step', async () => {
    const results: ImageEditorExport[] = [];
    const { editor, element } = fixture({ onExport(result) { results.push(result); } });
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="crop"]').click();
    expect(element('[data-crop-controls]').hidden).toBe(false);
    for (const [key, value] of [['width', '60'], ['height', '50'], ['x', '10'], ['y', '5']]) {
      const field = element<HTMLInputElement>(`[data-crop-field="${key}"]`);
      field.value = value!; field.dispatchEvent(new Event('change'));
    }
    element('[data-export]').click();
    await expect.poll(() => results.length).toBe(1);
    const bitmap = await createImageBitmap(results[0]!.blob);
    try { expect([bitmap.width, bitmap.height]).toEqual([60, 50]); }
    finally { bitmap.close(); }
    expect(element('[data-crop-controls]').hidden).toBe(false);
    expect(element<HTMLInputElement>('[data-crop-field="width"]').valueAsNumber).toBe(60);
    // Moving the frame keeps its size; undo steps back through each field.
    element('[data-undo]').click();
    expect(element<HTMLInputElement>('[data-crop-field="y"]').valueAsNumber).toBe(0);
    expect(element('[data-image-info]').textContent).toContain('60 × 50');
    for (let step = 0; step < 3; step++) element('[data-undo]').click();
    expect(element('[data-image-info]').textContent).toContain('100 × 80');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    element('[data-redo]').click();
    expect(element('[data-image-info]').textContent).toContain('60 × 80');
  });

  it('reports callback and decode failures without losing the current image or disabling future exports', async () => {
    const onExport = vi.fn().mockRejectedValueOnce(new Error('Host could not save the PNG.')).mockResolvedValue(undefined);
    const { editor, element, drawLine } = fixture({ onExport });
    await editor.loadImage(await imageFile());
    await drawLine(24, 16);
    await expect(editor.loadImage(new Blob(['broken']), 'broken.png')).rejects.toThrow();
    expect(element('[data-count]').textContent).toBe('1');
    expect(element('[data-image-info]').textContent).toContain('photo.png');
    element('[data-export]').click();
    await expect.poll(() => element('[data-message]').textContent).toContain('Host could not save the PNG.');
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    element('[data-export]').click();
    await expect.poll(() => onExport.mock.calls.length).toBe(2);
    await expect.poll(() => element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
  });

  it('closes superseded and late private bitmaps through overlapping loads, destruction, and remounting', async () => {
    const first = await createImageBitmap(new ImageData(20, 10));
    const second = await createImageBitmap(new ImageData(30, 15));
    const late = await createImageBitmap(new ImageData(40, 20));
    cleanup.push(() => { first.close(); second.close(); late.close(); });
    const closed = [first, second, late].map(bitmap => vi.spyOn(bitmap, 'close'));
    const pending: ((bitmap: ImageBitmap) => void)[] = [];
    const decode = vi.spyOn(globalThis, 'createImageBitmap').mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const { editor, element, container, sibling } = fixture();
    const older = editor.loadImage(new Blob(), 'first.png');
    const newer = editor.loadImage(new Blob(), 'second.png');
    pending[1]!(second); await newer;
    pending[0]!(first); await older;
    expect(closed[0]).toHaveBeenCalledOnce();
    expect(element('[data-image-info]').textContent).toContain('second.png · 30 × 15');
    const last = editor.loadImage(new Blob(), 'late.png');
    editor.destroy();
    expect(closed[1]).toHaveBeenCalledOnce();
    pending[2]!(late); await last;
    expect(closed[2]).toHaveBeenCalledOnce();
    expect(container.children.length).toBe(1);
    expect(container.firstElementChild).toBe(sibling);
    decode.mockRestore();
    const next = mountEditor(container, { onExport() {} });
    cleanup.push(next.destroy);
    await next.loadImage(await imageFile('remounted.png'));
    expect(container.querySelector('[data-image-editor]')!.shadowRoot!.querySelector('[data-image-info]')!.textContent).toContain('remounted.png');
  });

  it('supports crop edge handles and aspect-ratio presets as single undo steps', async () => {
    const { editor, element, root } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(200, 100));
    const field = (key: string) => element<HTMLInputElement>(`[data-crop-field="${key}"]`);
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const edge = root.querySelector('[data-crop-edge="e"] rect:last-child')!;
    const box = edge.getBoundingClientRect();
    const preview = canvas.getBoundingClientRect();
    const scale = root.querySelector('[data-crop-frame]')!.getBoundingClientRect().width / 200;
    const x = box.left + box.width / 2 - preview.left;
    const y = box.top + box.height / 2 - preview.top;
    await commands.uiPointer('down', x, y);
    await commands.uiPointer('move', x - 40 * scale, y);
    await commands.uiPointer('up', x - 40 * scale, y);
    expect(Math.abs(field('width').valueAsNumber - 160)).toBeLessThanOrEqual(1);
    expect(field('height').valueAsNumber).toBe(100);
    // Applying a 1:1 ratio fits a centered square and keeps the ratio when resizing via a field.
    element('[data-crop-preset="2"]').click();
    expect(element('[data-crop-preset="2"]').getAttribute('aria-pressed')).toBe('true');
    expect([field('width').valueAsNumber, field('height').valueAsNumber]).toEqual([100, 100]);
    commitValue(field('width'), '60');
    expect([field('width').valueAsNumber, field('height').valueAsNumber]).toEqual([60, 60]);
    element('[data-undo]').click();
    expect([field('width').valueAsNumber, field('height').valueAsNumber]).toEqual([100, 100]);
  });

  it('supports keyboard undo/redo, double-click slider reset, Compare original, and zoomed wheel pan', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(200, 100));
    const compare = element<HTMLButtonElement>('[data-compare]');
    const natural = element<HTMLButtonElement>('[data-natural-size]');
    expect(compare.disabled).toBe(true);
    expect(natural.disabled).toBe(true);
    element('[data-tool="finetune"]').click();
    const brightness = element<HTMLInputElement>('[data-brightness-slider]');
    commitValue(brightness, '160');
    expect(compare.disabled).toBe(false);
    expect(element('[data-brightness]').hasAttribute('data-changed')).toBe(true);
    // Hold Compare to preview the original without modifying history.
    compare.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(element('[data-compare-badge]').hidden).toBe(false);
    compare.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect(element('[data-compare-badge]').hidden).toBe(true);
    // Double-click resets the adjustment to neutral as one undo step.
    brightness.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(brightness.valueAsNumber).toBe(100);
    // Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z undo and redo outside text fields.
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
    expect(brightness.valueAsNumber).toBe(160);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, composed: true, cancelable: true }));
    expect(brightness.valueAsNumber).toBe(100);
    // Selection chrome hides outside Annotate, and zoomed wheel pans cleanly.
    element('[data-tool="annotate"]').click();
    await drawRectangle(element);
    expect(element('[data-selection]').hasAttribute('hidden')).toBe(false);
    element('[data-tool="resize"]').click();
    expect(element('[data-selection]').hasAttribute('hidden')).toBe(true);
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    zoom.value = '4'; zoom.dispatchEvent(new Event('change'));
    element('[data-stage]').dispatchEvent(new WheelEvent('wheel', { deltaX: 40, deltaY: 20, bubbles: true, cancelable: true }));
    expect(zoom.value).toBe('4');
  });

  it('auto-applies Resize after typing, scales downscaled previews relative to natural size, and shows a size badge', async () => {
    const { editor, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(2000, 1000));
    element('[data-tool="resize"]').click();
    const zoom = element<HTMLSelectElement>('[data-zoom]');
    const badge = element('[data-resize-badge]');
    const natural = element<HTMLButtonElement>('[data-natural-size]');
    const width = element<HTMLInputElement>('[data-output-width]');
    const initialZoom = zoom.options[0]!.textContent!;
    expect(badge.hidden).toBe(true);
    expect(natural.hidden).toBe(false);
    expect(natural.disabled).toBe(true);
    // Typing pauses auto-apply without requiring Enter, keeping the natural fit scale so the image visibly shrinks.
    previewValue(width, '1000');
    expect(element('[data-image-info]').textContent).toContain('2000 × 1000');
    await expect.poll(() => element('[data-image-info]').textContent, { timeout: 2000 }).toContain('1000 × 500');
    expect(badge.hidden).toBe(false);
    expect(natural.disabled).toBe(false);
    expect(badge.textContent).toBe('1000 × 500 · 50%');
    expect(zoom.options[0]!.textContent).toBe(initialZoom);
    // Leaving Resize refits the resized image to the stage and hides the badge and Natural size button.
    element('[data-tool="annotate"]').click();
    expect(badge.hidden).toBe(true);
    expect(natural.hidden).toBe(true);
    expect(Number.parseInt(zoom.options[0]!.textContent!, 10)).toBeGreaterThan(Number.parseInt(initialZoom, 10));
    // Returning to Resize shows the relative scale, badge, and Natural size button again; Natural size clears the resize.
    element('[data-tool="resize"]').click();
    expect(badge.hidden).toBe(false);
    expect(natural.hidden).toBe(false);
    expect(zoom.options[0]!.textContent).toBe(initialZoom);
    natural.click();
    expect(badge.hidden).toBe(true);
    expect(natural.disabled).toBe(true);
    expect(element('[data-image-info]').textContent).toContain('2000 × 1000');
    // Upscaling extrapolates past the stage behind the translucent editor chrome.
    const overflow = element<HTMLCanvasElement>('[data-overflow-preview]');
    expect(overflow.hidden).toBe(true);
    commitValue(width, '3000');
    await expect.poll(() => overflow.hidden).toBe(false);
    expect(badge.textContent).toBe('3000 × 1500 · 150%');
    element('[data-tool="crop"]').click();
    expect(overflow.hidden).toBe(true);
  });
});

describe('embedding as a crop dialog', () => {
  const field = (element: ReturnType<typeof fixture>['element'], key: string) => element<HTMLInputElement>(`[data-crop-field="${key}"]`).valueAsNumber;
  const frame = (element: ReturnType<typeof fixture>['element']) => ['x', 'y', 'width', 'height'].map(key => field(element, key));

  it('opens on the first crop preset, starting a numeric ratio as an unchanged crop, and validates presets', async () => {
    for (const cropPresets of [[], 'square', [{ label: '', ratio: 1 }], [{ label: 'Zero', ratio: 0 }], [{ label: 'Text', ratio: '4:3' }], [null]]) {
      expect(() => mountEditor(document.createElement('div'), { onExport() {}, cropPresets: cropPresets as never })).toThrow(TypeError);
    }
    expect(() => mountEditor(document.createElement('div'), { onExport() {}, cropOnly: 'yes' as never })).toThrow(TypeError);
    const defaults = fixture(undefined, 1100);
    expect([...defaults.root.querySelectorAll('[data-crop-preset]')].map(chip => chip.textContent)).toEqual(['Free', 'Original', '1:1', '4:3', '16:9']);
    const results: ImageEditorExport[] = [];
    const { editor, element, root } = fixture({
      onExport(result) { results.push(result); },
      cropPresets: [{ label: 'Social', ratio: 1200 / 630 }, { label: 'Free', ratio: 'free' }, { label: 'Square', ratio: 1 }],
    }, 1100);
    const chips = () => [...root.querySelectorAll('[data-crop-preset]')];
    expect(chips().map(chip => chip.textContent)).toEqual(['Social', 'Free', 'Square']);
    await editor.loadImage(imageCanvas(400, 300));
    expect(chips().map(chip => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    // The largest centered 1.91:1 frame is where the image starts: nothing to undo, nothing to revert.
    expect(frame(element)).toEqual([0, 45, 400, 210]);
    expect(element('[data-image-dims]').textContent).toBe(' · 400 × 210');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    expect(element('[data-revert]').hasAttribute('data-unchanged')).toBe(true);
    element('[data-orientation="right"]').click();
    expect(element('[data-image-dims]').textContent).toBe(' · 210 × 400');
    // Revert returns to that start in one step, which one Undo takes back.
    element('[data-revert]').click();
    expect(frame(element)).toEqual([0, 45, 400, 210]);
    expect(chips().map(chip => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    element('[data-undo]').click();
    expect(element('[data-image-dims]').textContent).toBe(' · 210 × 400');
    element('[data-redo]').click();
    element('[data-crop-preset="2"]').click();
    expect(frame(element)).toEqual([50, 0, 300, 300]);
    element('[data-crop-preset="0"]').click();
    element('[data-export]').click();
    await expect.poll(() => results.length).toBe(1);
    const bitmap = await createImageBitmap(results[0]!.blob);
    try { expect([bitmap.width, bitmap.height]).toEqual([400, 210]); }
    finally { bitmap.close(); }
  });

  it.each([[358, 420], [960, 420], [600, 300]])('fits a crop-only editor in a %sx%spx dialog with only crop controls', async (width, height) => {
    const { editor, element, root, host } = fixture({
      onExport() {}, cropOnly: true, layout: 'stage', labels: { done: 'Crop & upload' },
      cropPresets: [{ label: 'Original', ratio: 'original' }, { label: '1.91:1', ratio: 1200 / 630 }, { label: '16:9', ratio: 16 / 9 }, { label: '4:3', ratio: 4 / 3 }, { label: '1:1', ratio: 1 }],
    }, width, height);
    expect(host.hasAttribute('data-crop-only')).toBe(true);
    expect(element('.empty-preview span').getBoundingClientRect().width).toBe(0);
    await editor.loadImage(imageCanvas(400, 300));
    const workbench = element('.workbench').getBoundingClientRect();
    // The editor takes the dialog's height, down to a 360px minimum.
    expect(workbench.height).toBeCloseTo(Math.max(height, 360), 0);
    expect(element('[data-stage]').getBoundingClientRect().height).toBeGreaterThan(180);
    for (const hidden of ['.tool-rail', '.open-button', '[data-compare]', '.zoom-tools', '[data-natural-size]', '.crop-fields']) {
      expect(element(hidden).getBoundingClientRect().width, hidden).toBe(0);
    }
    const shown = ['[data-revert]', '[data-undo]', '[data-redo]', '[data-export]', '[data-crop-overlay]',
      ...['left', 'right', 'horizontal', 'vertical'].map(action => `.geometry-tools [data-orientation="${action}"]`),
      ...[0, 1, 2, 3, 4].map(index => `[data-crop-preset="${index}"]`)];
    for (const selector of shown) {
      const rect = element(selector).getBoundingClientRect();
      expect(rect.width, selector).toBeGreaterThan(0);
      expect(rect.left, selector).toBeGreaterThanOrEqual(workbench.left);
      expect(rect.right, selector).toBeLessThanOrEqual(workbench.right);
      expect(rect.bottom, selector).toBeLessThanOrEqual(workbench.bottom);
    }
    expect(element('[data-export]').textContent).toBe('Crop & upload');
    expect(element('[data-crop-preset="0"]').getAttribute('aria-pressed')).toBe('true');
    // The host loads images; a dropped file does not start replacing the one being cropped.
    const transfer = new DataTransfer();
    transfer.items.add(await imageFile('dropped.png'));
    element('.workbench').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    expect(element('[data-message]').textContent).toBe('Opened image. Drag the crop frame, edges, or corners. Releasing applies the crop.');
    expect(root.querySelector('[data-image-name]')!.textContent).toBe('image');
  });

  it('moves and resizes the crop frame from the keyboard, rotates from its buttons, and cancels with Escape', async () => {
    const { editor, element, root } = fixture({
      onExport() {}, cropOnly: true,
      cropPresets: [{ label: 'Free', ratio: 'free' }, { label: 'Square', ratio: 1 }],
      labels: { cropApplied: 'Recorte aplicado: {width} × {height}.' },
    }, 600, 480);
    await editor.loadImage(imageCanvas(400, 300));
    const overlay = element('[data-crop-overlay]');
    const undo = element<HTMLButtonElement>('[data-undo]');
    expect(overlay.getAttribute('tabindex')).toBe('0');
    expect(overlay.getAttribute('aria-label')).toBe(resolveLabels(undefined).cropFrame);
    overlay.focus();
    expect(root.activeElement).toBe(overlay);
    // Held keys are one gesture, applied when the last is released; a step is 1% of the image.
    await userEvent.keyboard('{Shift>}{ArrowLeft>2}{ArrowUp>}');
    expect(overlay.hasAttribute('data-dragging')).toBe(true);
    expect(frame(element)).toEqual([0, 0, 392, 297]);
    expect(undo.disabled).toBe(true);
    await userEvent.keyboard('{/ArrowLeft}{/ArrowUp}{/Shift}');
    expect(overlay.hasAttribute('data-dragging')).toBe(false);
    expect(element('[data-message]').textContent).toBe('Recorte aplicado: 392 × 297.');
    await userEvent.keyboard('{ArrowRight>3}{ArrowDown>}{/ArrowRight}{/ArrowDown}');
    // Moving stays inside the image.
    expect(frame(element)).toEqual([8, 3, 392, 297]);
    await userEvent.keyboard('{ArrowLeft>}');
    expect(frame(element)).toEqual([4, 3, 392, 297]);
    await userEvent.keyboard('{Escape}{/ArrowLeft}');
    expect(frame(element)).toEqual([8, 3, 392, 297]);
    undo.click();
    expect(frame(element)).toEqual([0, 0, 392, 297]);
    undo.click();
    expect(frame(element)).toEqual([0, 0, 400, 300]);
    expect(undo.disabled).toBe(true);
    element('[data-redo]').click();
    element('[data-redo]').click();
    // A ratio holds while resizing, from the right or bottom edge with the other side centered.
    element('[data-crop-preset="1"]').click();
    expect(frame(element)).toEqual([54, 0, 300, 300]);
    overlay.focus();
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    expect(frame(element)).toEqual([54, 2, 296, 296]);
    const rotate = element('.geometry-tools [data-orientation="left"]');
    rotate.focus();
    await userEvent.keyboard('{Enter}');
    expect(element('[data-message]').textContent).toBe('Rotated image left 90°.');
    expect(element('[data-image-dims]').textContent).toBe(' · 296 × 296');
    expect(frame(element)).toEqual([2, 50, 296, 296]);
  });

  it.runIf(server.browser === 'chromium')('drags the crop frame and its corners with touch in a phone-sized dialog', async () => {
    const { editor, element, root } = fixture({ onExport() {}, cropOnly: true }, 358, 480);
    await editor.loadImage(imageCanvas(400, 300));
    const preview = element('[data-preview]').getBoundingClientRect();
    const scale = root.querySelector('[data-crop-frame]')!.getBoundingClientRect().width / 400;
    const corner = root.querySelector('[data-crop-corner="se"] ellipse:last-child')!.getBoundingClientRect();
    const x = corner.left + corner.width / 2 - preview.left;
    const y = corner.top + corner.height / 2 - preview.top;
    await commands.uiTouch([{ x, y }, { x: x - 10, y: y - 10 }, { x: x - 100 * scale, y: y - 60 * scale }]);
    const [left, top, width, height] = frame(element);
    expect([left, top]).toEqual([0, 0]);
    expect(Math.abs(width! - 300)).toBeLessThanOrEqual(1);
    expect(Math.abs(height! - 240)).toBeLessThanOrEqual(1);
    // Off the frame's center, where Center crop now sits.
    const body = root.querySelector('[data-crop-frame]')!.getBoundingClientRect();
    const start = { x: body.left + body.width / 4 - preview.left, y: body.top + body.height / 4 - preview.top };
    await commands.uiTouch([start, { x: start.x + 5, y: start.y + 5 }, { x: start.x + 50 * scale, y: start.y + 30 * scale }]);
    const [movedX, movedY] = frame(element);
    expect(Math.abs(movedX! - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(movedY! - 30)).toBeLessThanOrEqual(1);
    element('[data-undo]').click();
    element('[data-undo]').click();
    expect(frame(element)).toEqual([0, 0, 400, 300]);
  });

  it('shows every string through labels, escapes them, and rejects unknown or non-string labels', async () => {
    expect(() => mountEditor(document.createElement('div'), { onExport() {}, labels: { dnoe: 'Done' } as never })).toThrow(TypeError);
    expect(() => mountEditor(document.createElement('div'), { onExport() {}, labels: { done: 5 } as never })).toThrow(TypeError);
    const labels = Object.fromEntries(Object.keys(resolveLabels(undefined)).map(key => [key, `‹${key}›`]));
    const { editor, element, root } = fixture({ onExport() {}, labels }, 1100);
    // Any word left after removing the markers (and hex colors) is a string the host could not replace.
    function untranslated(): string[] {
      const found: string[] = [];
      const check = (text: string): void => {
        if (/[A-Za-z]{2,}/.test(text.replace(/‹\w+›/g, '').replace(/#[0-9a-f]{6}/gi, ''))) found.push(text);
      };
      const walker = document.createTreeWalker(element('.workbench'), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node instanceof Text) check(node.data);
        else for (const name of ['aria-label', 'title', 'aria-valuetext']) check((node as Element).getAttribute(name) ?? '');
      }
      return found;
    }
    expect(untranslated()).toEqual([]);
    await editor.loadImage(imageCanvas(400, 300), '‹photo›');
    for (const tool of ['finetune', 'filter', 'background', 'annotate', 'resize', 'crop']) element(`[data-tool="${tool}"]`).click();
    expect(untranslated()).toEqual([]);
    expect([...root.querySelectorAll('[data-crop-preset]')].map(chip => chip.textContent)).toEqual(['‹free›', '‹original›', '1:1', '4:3', '16:9']);
    element('[data-orientation="right"]').click();
    expect(element('[data-message]').textContent).toBe('‹rotatedRight›');
    // Labels are text, never markup.
    const marked = fixture({ onExport() {}, labels: { done: '<b>Crop</b> & "upload"' }, cropPresets: [{ label: '<i>Wide</i>', ratio: 2 }] });
    expect(marked.element('[data-export]').textContent).toBe('<b>Crop</b> & "upload"');
    expect(marked.element('[data-crop-preset="0"]').textContent).toBe('<i>Wide</i>');
    expect(marked.root.querySelector('b, i')).toBeNull();
  });
});

describe('embedding in a dialog with Close', () => {
  it.each([false, true])('puts Close in place of Open and opens no dropped or pasted files (cropOnly: %s)', async cropOnly => {
    expect(() => mountEditor(document.createElement('div'), { onExport() {}, onClose: 'close' as never })).toThrow(TypeError);
    const onClose = vi.fn();
    const { editor, element, root } = fixture({ onExport() {}, onClose, cropOnly, labels: { close: 'Fechar' } }, 900, 640);
    const close = element<HTMLButtonElement>('[data-close]');
    expect([close.getAttribute('aria-label'), close.title]).toEqual(['Fechar', 'Fechar']);
    expect(element('.open-button').getBoundingClientRect().width).toBe(0);
    expect(element('.empty-preview span').getBoundingClientRect().width).toBe(0);
    // Close works before an image arrives, so a failed load never traps the user in the dialog.
    expect(close.getBoundingClientRect().width).toBeGreaterThan(0);
    close.click();
    expect(onClose).toHaveBeenCalledTimes(1);
    await editor.loadImage(imageCanvas(400, 300));
    const message = element('[data-message]').textContent;
    const transfer = new DataTransfer();
    transfer.items.add(await imageFile('dropped.png'));
    element('.workbench').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    const clipboard = new DataTransfer();
    clipboard.items.add(await imageFile('pasted.png'));
    element('.workbench').dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, composed: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(element('[data-message]').textContent).toBe(message);
    expect(root.querySelector('[data-image-name]')!.textContent).toBe('image');
    close.click();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps Open, drop, and paste and hides Close when no onClose is given', async () => {
    const { element } = fixture(undefined, 900, 640);
    expect(element('[data-close]').hidden).toBe(true);
    expect(element('.open-button').getBoundingClientRect().width).toBeGreaterThan(0);
    const transfer = new DataTransfer();
    transfer.items.add(await imageFile('dropped.png'));
    element('.workbench').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    await expect.poll(() => element('[data-image-name]').textContent).toBe('dropped.png');
    // Firefox gives a synthetic paste event no files, so pasting is checked in Chromium and WebKit.
    if (server.browser === 'firefox') return;
    const clipboard = new DataTransfer();
    clipboard.items.add(await imageFile('pasted.png'));
    element('.workbench').dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, composed: true, cancelable: true }));
    await expect.poll(() => element('[data-image-name]').textContent).toBe('pasted.png');
  });
});

describe('Escape in a dialog that prevents it first', () => {
  it('still stops drawing, cancels typing on the image, and restores a field draft, once per press', async () => {
    preventEscapeOnPage();
    const { editor, sibling, element } = fixture(undefined, 1100);
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-tool="annotate"]').click();
    const list = annotationState(element('[data-preview]').getRootNode() as ShadowRoot);
    const line = element('[data-line]');
    line.click();
    const canvas = element('[data-preview]').getBoundingClientRect();
    sibling.focus();
    await commands.uiPointer('down', canvas.width / 2 - 40, canvas.height / 2 - 20);
    await commands.uiPointer('move', canvas.width / 2, canvas.height / 2);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(list.count).toBe(0);
    expect(line.getAttribute('aria-pressed')).toBe('false');

    await drawRectangle(element);
    const width = customStrokeWidth(element);
    width.focus();
    previewValue(width, '7');
    await userEvent.keyboard('{Escape}');
    expect(width.valueAsNumber).toBe(1);

    element('[data-text]').click();
    const layer = element('[data-inline-text-layer]');
    expect(layer.hidden).toBe(false);
    await userEvent.keyboard('Draft');
    await userEvent.keyboard('{Escape}');
    expect(layer.hidden).toBe(true);
    expect(element('[data-message]').dataset.kind).not.toBe('error');
  });
});
