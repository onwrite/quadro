import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import { mountDemo } from '../src/app.js';
import { annotationState } from '../../../packages/ui/test/annotations.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    demoPointer(action: 'down' | 'move' | 'up' | 'release', x?: number, y?: number): Promise<void>;
    demoDensity(density: number): Promise<void>;
    downloadDemo(): Promise<{ name: string; bytes: number[] }>;
  }
}

const cleanup: (() => void)[] = [];

/**
 * Selection outlines and rectangle handles sit 4 CSS px outside a shape's
 * painted stroke. Demo rectangles get a 1px stroke, so at 100% zoom they clear
 * the geometry by 4.5 CSS px; pass the stroke's on-screen width otherwise.
 */
const clearance = (strokeCss = 1): number => strokeCss / 2 + 4;
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.restoreAllMocks();
  await commands.demoPointer('release');
});

function source(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(80, 90, 100)';
  context.fillRect(0, 0, width, height);
  return canvas;
}

async function imageFile(name: string, width = 120, height = 80): Promise<File> {
  const blob = await new Promise<Blob>((resolve, reject) => source(width, height).toBlob((value) => value ? resolve(value) : reject(new Error('PNG encoding failed.'))));
  return new File([blob], name, { type: 'image/png' });
}

async function quadrantFile(): Promise<File> {
  const canvas = source(120, 480); // Portrait fixture requires refitting on quarter turns.
  const context = canvas.getContext('2d')!;
  for (const [color, x, y] of [
    ['rgb(240, 30, 20)', 0, 0], ['rgb(20, 180, 40)', 60, 0],
    ['rgb(20, 60, 220)', 0, 240], ['rgb(230, 180, 10)', 60, 240],
  ] as const) {
    context.fillStyle = color;
    context.fillRect(x, y, 60, 240);
  }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed.'))));
  return new File([blob], 'quadrants.png', { type: 'image/png' });
}

async function fixture() {
  const root = document.createElement('div');
  document.body.append(root);
  const dispose = mountDemo(root);
  cleanup.push(() => root.remove(), dispose);
  const shadow = root.querySelector('[data-image-editor]')!.shadowRoot!;
  await expect.poll(() => shadow.querySelector('[data-image-info]')?.textContent).toContain('Northern lights');
  return { root: shadow, dispose };
}

async function showTool(name: 'Crop' | 'Finetune' | 'Annotate' | 'Resize'): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  await button.click();
}

async function open(file: File): Promise<void> {
  await page.getByLabelText('Open image').upload(file);
}

async function drawLine(root: ShadowRoot, width = 120, height = 80): Promise<void> {
  await page.getByRole('button', { name: 'Line', exact: true }).click();
  const canvas = root.querySelector('canvas')!.getBoundingClientRect();
  await commands.demoPointer('down', canvas.width / 2 - width * 0.4, canvas.height / 2 + height * 0.15);
  await commands.demoPointer('up', canvas.width / 2 + width * 0.25, canvas.height / 2 - height * 0.15);
  await page.getByRole('button', { name: 'Line', exact: true }).click();
}

async function drawRectangle(root: ShadowRoot, width = 120, height = 80): Promise<void> {
  const button = page.getByRole('button', { name: 'Rectangle', exact: true });
  await button.click();
  const canvas = root.querySelector('canvas')!.getBoundingClientRect();
  await commands.demoPointer('down', canvas.width / 2 - width * 0.2, canvas.height / 2 - height * 0.2);
  await commands.demoPointer('up', canvas.width / 2 + width * 0.2, canvas.height / 2 + height * 0.2);
  await button.click();
}

async function exportPixels() {
  const download = await commands.downloadDemo();
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(download.bytes)], { type: 'image/png' }));
  try {
    const target = source(bitmap.width, bitmap.height);
    const context = target.getContext('2d')!;
    context.clearRect(0, 0, target.width, target.height);
    context.drawImage(bitmap, 0, 0);
    return { name: download.name, width: bitmap.width, height: bitmap.height, pixels: context.getImageData(0, 0, bitmap.width, bitmap.height).data, pixel: (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data) };
  } finally { bitmap.close(); }
}

describe('vanilla SDK demo', () => {
  it.each(['Line', 'Rectangle'] as const)('draws and moves %s at zoom and high density and discards its draft when zoom changes', async tool => {
    const { root, dispose } = await fixture();
    try {
      await open(await imageFile('draw.png'));
      await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('draw.png');
      await showTool('Annotate');
      await commands.demoDensity(2);
      const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
      await expect.poll(() => canvas.width).toBe(Math.round(canvas.getBoundingClientRect().width * 2));
      await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
      const button = page.getByRole('button', { name: tool, exact: true });
      await button.click();
      const list = annotationState(root);
      expect(list.count).toBe(0);
      const box = canvas.getBoundingClientRect();
      await commands.demoPointer('down', box.width / 2 - 80, box.height / 2 - 40);
      await commands.demoPointer('up', box.width / 2 + 80, box.height / 2 + 40);
      expect(list.count).toBe(1);
      expect(root.querySelector(`[data-${tool.toLowerCase()}]`)!.getAttribute('aria-pressed')).toBe('true');
      const outline = root.querySelector<SVGPathElement>('[data-outline] path')!;
      await expect.poll(() => outline.getBoundingClientRect().width).toBeGreaterThan(0);
      const original = outline.getBoundingClientRect();
      await commands.demoPointer('down', box.width / 2, box.height / 2);
      await commands.demoPointer('up', box.width / 2 + 24, box.height / 2 + 12);
      expect(list.count).toBe(1);
      expect(root.querySelector(`[data-${tool.toLowerCase()}]`)!.getAttribute('aria-pressed')).toBe('true');
      await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(original.left + 24);
      expect(outline.getBoundingClientRect().top).toBeCloseTo(original.top + 12);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect.poll(() => outline.getBoundingClientRect().left).toBeCloseTo(original.left);
      expect(outline.getBoundingClientRect().top).toBeCloseTo(original.top);
      const png = await exportPixels();
      expect(png.pixel(60, 40)[1]).toBeGreaterThan(100);
      await button.click();
      await commands.demoPointer('down', box.width / 2 - 100, box.height / 2 + 60);
      await commands.demoPointer('move', box.width / 2, box.height / 2 + 50);
      expect(list.count).toBe(2);
      const zoom = root.querySelector<HTMLSelectElement>('[data-zoom]')!;
      zoom.value = '1';
      zoom.dispatchEvent(new Event('change'));
      await commands.demoPointer('up', box.width / 2 + 60, box.height / 2 + 40);
      expect(list.count).toBe(1);
      expect(root.querySelector(`[data-${tool.toLowerCase()}]`)!.getAttribute('aria-pressed')).toBe('true');
      expect((await exportPixels()).pixels).toEqual(png.pixels);
    } finally {
      dispose();
      await commands.demoDensity(1);
    }
  });

  function setAdjustment(root: ShadowRoot, key: 'brightness' | 'contrast' | 'saturation', percent: number): void {
    const slider = root.querySelector<HTMLInputElement>(`[data-${key}-slider]`)!;
    slider.value = String(percent);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function releaseAdjustment(root: ShadowRoot, key: 'brightness' | 'contrast' | 'saturation'): void {
    root.querySelector(`[data-${key}-slider]`)!.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function resetAdjustment(key: 'brightness' | 'contrast' | 'saturation'): Promise<void> {
    // The desktop panel shows every slider with its reset.
    await page.getByRole('button', { name: `Reset ${key}`, exact: true }).click();
  }

  async function commitSize(): Promise<void> {
    await page.getByLabelText('Output width', { exact: true }).element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }

  // The desktop resize rail restores natural size in one click and opens the size fields from their item.
  async function restoreSize(): Promise<void> {
    await page.getByRole('button', { name: 'Restore natural size', exact: true }).click();
  }

  async function openSize(root: ShadowRoot): Promise<void> {
    // The desktop panel shows the size fields; nothing to open.
    expect(root.querySelector('[data-size-fields], .size-fields')).not.toBeNull();
  }

  it('previews brightness beneath annotations, commits on release, and resets from the desktop rail', async () => {
    const { root } = await fixture();
    await open(await imageFile('brightness.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('brightness.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const original = await exportPixels();
    const list = annotationState(root);
    const id = list.selectedId;
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const previewPixel = () => Array.from(canvas.getContext('2d')!.getImageData((canvas.width - 120) / 2 + 5, (canvas.height - 80) / 2 + 5, 1, 1).data);
    await showTool('Finetune');
    setAdjustment(root, 'brightness', 125);
    setAdjustment(root, 'brightness', 150);
    await expect.poll(previewPixel).toEqual([102, 115, 127, 255]);
    expect(root.querySelector<HTMLButtonElement>('[data-export]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[data-tool="crop"]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLFieldSetElement>('[data-size-controls]')!.disabled).toBe(false);
    expect(canvas.style.pointerEvents).toBe('none');
    releaseAdjustment(root, 'brightness');
    expect(list.selectedId).toBe(id);
    expect(canvas.style.pointerEvents).toBe('');
    const brightened = await exportPixels();
    expect(brightened.pixel(5, 5)).toEqual([102, 115, 127, 255]);
    // The green annotation composites over adjusted source pixels; its own paint is unchanged.
    const center = brightened.pixel(60, 40);
    for (const [index, expected] of [89, 134, 138].entries()) expect(Math.abs(center[index]! - expected)).toBeLessThanOrEqual(1);
    expect(center[3]).toBe(255);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(brightened.pixels);
    await resetAdjustment('brightness');
    await expect.poll(previewPixel).toEqual([80, 90, 100, 255]);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(brightened.pixels);
    await resetAdjustment('brightness');
    releaseAdjustment(root, 'brightness');
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(brightened.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.count).toBe(0); // One history entry for the entire first adjustment.
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
  });

  it.each(['contrast', 'saturation'] as const)('combines %s with earlier adjustments, applies one undo step, and resets only that adjustment', async key => {
    const { root } = await fixture();
    await open(await imageFile(`${key}.png`));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain(`${key}.png`);
    await showTool('Annotate');
    await drawRectangle(root);
    await showTool('Finetune');
    setAdjustment(root, 'brightness', 150);
    releaseAdjustment(root, 'brightness');
    if (key === 'saturation') {
      setAdjustment(root, 'contrast', 50);
      releaseAdjustment(root, 'contrast');
    }
    const prior = await exportPixels();
    const expected = key === 'contrast' ? [105, 117, 130, 255] : [110, 116, 123, 255];
    const resetPixel = key === 'contrast' ? [102, 115, 127, 255] : [105, 117, 130, 255];
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const previewPixel = () => Array.from(canvas.getContext('2d')!.getImageData((canvas.width - 120) / 2 + 5, (canvas.height - 80) / 2 + 5, 1, 1).data);
    setAdjustment(root, key, 150);
    setAdjustment(root, key, 50);
    await expect.poll(previewPixel).toEqual(expected);
    expect(root.querySelector<HTMLButtonElement>('[data-brightness]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[data-export]')!.disabled).toBe(false);
    expect(canvas.style.pointerEvents).toBe('none');
    releaseAdjustment(root, key);
    const combined = await exportPixels();
    expect([combined.width, combined.height]).toEqual([120, 80]);
    expect(combined.pixel(5, 5)).toEqual(expected);
    const center = combined.pixel(60, 40);
    const painted = key === 'contrast' ? [90, 135, 140] : [95, 135, 134];
    for (const [index, channel] of painted.entries()) expect(Math.abs(center[index]! - channel)).toBeLessThanOrEqual(1);
    expect(center[3]).toBe(255);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(prior.pixels);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(combined.pixels);
    await resetAdjustment(key);
    await expect.poll(previewPixel).toEqual(resetPixel);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(combined.pixels);
    await resetAdjustment(key);
    releaseAdjustment(root, key);
    expect(root.querySelector<HTMLInputElement>('[data-brightness-slider]')!.valueAsNumber).toBe(150);
    if (key === 'saturation') expect(root.querySelector<HTMLInputElement>('[data-contrast-slider]')!.valueAsNumber).toBe(50);
    expect((await exportPixels()).pixels).toEqual(prior.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(combined.pixels);
  });

  it.each(['brightness', 'contrast', 'saturation'] as const)('preserves redo on canceled/unchanged %s and cancels drafts on image replacement or teardown', async key => {
    const { root, dispose } = await fixture();
    await open(await imageFile(`cancel-${key}.png`));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain(`cancel-${key}.png`);
    await showTool('Annotate');
    await drawLine(root);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await showTool('Finetune');
    for (const finish of ['Escape', 'unchanged'] as const) {
      setAdjustment(root, key, 50);
      expect(root.querySelector(`[data-${key}-value]`)!.textContent).toBe('-50');
      if (finish === 'Escape') {
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }));
      } else {
        setAdjustment(root, key, 100);
        releaseAdjustment(root, key);
      }
      expect(root.querySelector<HTMLInputElement>(`[data-${key}-slider]`)!.valueAsNumber).toBe(100);
      expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    }
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    setAdjustment(root, key, 50);
    await open(await imageFile('replacement.png', 90, 60));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('replacement.png · 90 × 60');
    expect(root.querySelector<HTMLInputElement>(`[data-${key}-slider]`)!.valueAsNumber).toBe(100);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    setAdjustment(root, key, 150);
    dispose();
    expect(root.childElementCount).toBe(0);
  });

  // Crop fields hold the frame over the whole, uncropped image, in its natural pixels.
  function cropValues(root: ShadowRoot): number[] {
    return Array.from(root.querySelectorAll<HTMLInputElement>('[data-crop-field]'), input => input.valueAsNumber);
  }

  async function undoTimes(count: number): Promise<void> {
    for (let step = 0; step < count; step++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
  }

  // Each field that changes the frame applies the crop as its own undo step.
  async function setCrop(x: number, y: number, width: number, height: number) {
    for (const [label, value] of [['width', width], ['height', height], ['X', x], ['Y', y]] as const) {
      await page.getByLabelText(`Crop ${label}`, { exact: true }).fill(String(value));
    }
    await page.getByLabelText('Crop width', { exact: true }).click(); // Commit the last native input change.
  }

  it('applies locked output sizes without rounding drift and scales annotations, preview, and export in one history step', async () => {
    const { root } = await fixture();
    await open(await imageFile('output.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('output.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const original = await exportPixels();
    await showTool('Resize');
    await openSize(root);
    const width = page.getByLabelText('Output width', { exact: true });
    const dimensions = () => Array.from(root.querySelectorAll<HTMLInputElement>('[data-output-width], [data-output-height]'), input => input.valueAsNumber);
    expect(root.querySelector<HTMLInputElement>('[data-aspect-lock]')!.checked).toBe(true);
    await width.fill('240');
    expect(dimensions()).toEqual([240, 160]);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('120 × 80');
    await commitSize();
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('240 × 160');
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const outline = root.querySelector<SVGPathElement>('[data-outline] path')!;
    // Doubling the output doubles the stroke too; selection chrome shows in Annotate.
    await showTool('Annotate');
    await expect.poll(() => outline.getBoundingClientRect().width).toBeCloseTo(96 + 2 * clearance(2));
    await showTool('Resize');
    const resized = await exportPixels();
    expect([resized.width, resized.height]).toEqual([240, 160]);
    expect(resized.pixel(80, 80)).toEqual(original.pixel(40, 40));
    expect(resized.pixel(20, 20)).toEqual(original.pixel(10, 10));
    const left = (canvas.width - 240) / 2;
    const top = (canvas.height - 160) / 2;
    await expect.poll(() => Array.from(canvas.getContext('2d')!.getImageData(left + 80, top + 80, 1, 1).data)).toEqual(resized.pixel(80, 80));
    await commands.demoPointer('down', canvas.getBoundingClientRect().width / 2, canvas.getBoundingClientRect().height / 2);
    expect(root.querySelector<HTMLFieldSetElement>('[data-size-controls]')!.disabled).toBe(true);
    await commands.demoPointer('up', canvas.getBoundingClientRect().width / 2, canvas.getBoundingClientRect().height / 2);
    expect(root.querySelector<HTMLFieldSetElement>('[data-size-controls]')!.disabled).toBe(false);
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
    expect((await exportPixels()).pixels).toEqual(resized.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(dimensions()).toEqual([120, 80]);
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(resized.pixels);
    await restoreSize();
    expect(dimensions()).toEqual([120, 80]);
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(dimensions()).toEqual([240, 160]);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(dimensions()).toEqual([120, 80]);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(annotationState(root).count).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
  });

  it('combines free output sizing with cropping, displayed-axis flips, quarter turns, and natural-size reset', async () => {
    const { root } = await fixture();
    await open(await quadrantFile());
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('quadrants.png');
    await showTool('Crop');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    await showTool('Crop');
    expect(root.querySelector('[data-crop-overlay]')!.hasAttribute('hidden')).toBe(false);
    await setCrop(20, 10, 240, 80);
    await showTool('Finetune');
    await showTool('Annotate');
    await drawRectangle(root, 240, 80);
    const list = annotationState(root);
    const id = list.selectedId;
    await showTool('Resize');
    await openSize(root);
    await page.getByLabelText('Lock aspect ratio', { exact: true }).click();
    await page.getByLabelText('Output width', { exact: true }).fill('120');
    await page.getByLabelText('Lock aspect ratio', { exact: true }).click(); // Capture the new, freely chosen ratio.
    await page.getByLabelText('Output height', { exact: true }).fill('40');
    expect(root.querySelector<HTMLInputElement>('[data-output-width]')!.valueAsNumber).toBe(60);
    await page.getByLabelText('Output height', { exact: true }).fill('80');
    await commitSize();
    const png = await exportPixels();
    expect([png.width, png.height]).toEqual([120, 80]);
    expect(png.pixel(5, 5)).toEqual([20, 60, 220, 255]);
    expect(png.pixel(115, 5)).toEqual([240, 30, 20, 255]);
    expect(png.pixel(5, 75)).toEqual([230, 180, 10, 255]);
    expect(png.pixel(115, 75)).toEqual([20, 180, 40, 255]);
    const outline = root.querySelector<SVGPathElement>('[data-outline] path')!;
    // The free resize halves the width only, so the stroke is 0.5 CSS px wide on the sides.
    await showTool('Annotate');
    await expect.poll(() => outline.getBoundingClientRect().width).toBeCloseTo(48 + 2 * clearance(0.5));
    expect(outline.getBoundingClientRect().height).toBeCloseTo(32 + 2 * clearance());
    await showTool('Crop');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('80 × 120');
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    const turned = await exportPixels();
    expect([turned.width, turned.height]).toEqual([80, 120]);
    expect(turned.pixel(5, 5)).toEqual(png.pixel(5, 5));
    expect(turned.pixel(75, 115)).toEqual(png.pixel(115, 75));
    await showTool('Crop');
    // The frame spans the whole image at natural size, where the free resize halved the height.
    const [frameX, frameY, frameWidth, frameHeight] = cropValues(root);
    expect([frameWidth, frameHeight]).toEqual([80, 240]);
    await setCrop(frameX! + 4, frameY! + 20, 60, 180);
    await showTool('Finetune');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('60 × 90');
    const cropped = await exportPixels();
    expect([cropped.width, cropped.height]).toEqual([60, 90]);
    expect(cropped.pixel(5, 5)).toEqual(turned.pixel(9, 15));
    expect(list.selectedId).toBe(id);
    await showTool('Resize');
    await restoreSize();
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('60 × 180');
    const natural = await exportPixels();
    expect([natural.width, natural.height]).toEqual([60, 180]);
    await showTool('Annotate');
    await expect.poll(() => outline.getBoundingClientRect().height).toBeCloseTo(96 + 2 * clearance());
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(cropped.pixels);
    await undoTimes(4); // Width, height, X, and Y.
    expect((await exportPixels()).pixels).toEqual(turned.pixels);
  });

  it('rejects invalid output sizes, preserves redo on no-ops, and retains drafts through zoom while reopening resets the form', async () => {
    const { root } = await fixture();
    await open(await imageFile('validation.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('validation.png');
    await showTool('Annotate');
    await drawLine(root);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await showTool('Resize');
    await commitSize();
    expect(root.querySelector<HTMLButtonElement>('[data-natural-size]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    await openSize(root);
    for (const value of ['', '0', '-1', '1.5', '9007199254740992']) {
      await page.getByLabelText('Output width', { exact: true }).fill(value);
      await commitSize();
      expect(root.querySelector<HTMLInputElement>('[data-output-width]')!.validity.valid).toBe(false);
      expect(root.querySelector('[data-image-info]')?.textContent).toContain('120 × 80');
      expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
    }
    await page.getByLabelText('Output width', { exact: true }).fill('61');
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
    expect(root.querySelector<HTMLInputElement>('[data-output-width]')!.valueAsNumber).toBe(61);
    expect(root.querySelector<HTMLInputElement>('[data-output-height]')!.valueAsNumber).toBe(41);
    await commitSize();
    expect(root.querySelector('[data-image-info]')!.textContent).toContain('61 × 41');
    expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(true);
    await openSize(root);
    await page.getByLabelText('Output width', { exact: true }).fill('90');
    await commitSize();
    await page.getByLabelText('Lock aspect ratio', { exact: true }).click();
    await page.getByLabelText('Output width', { exact: true }).fill('100');
    await open(await imageFile('replacement.png', 90, 60));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('replacement.png · 90 × 60');
    expect(root.querySelector<HTMLInputElement>('[data-output-width]')!.valueAsNumber).toBe(90);
    expect(root.querySelector<HTMLInputElement>('[data-output-height]')!.valueAsNumber).toBe(60);
    expect(root.querySelector<HTMLInputElement>('[data-aspect-lock]')!.checked).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
  });

  it('keeps the output scale when cropping a downscaled image and restores natural size', async () => {
    const { root } = await fixture();
    await open(await imageFile('fractional.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('fractional.png');
    await showTool('Resize');
    await openSize(root);
    await page.getByLabelText('Output width', { exact: true }).fill('90');
    await commitSize();
    await showTool('Crop');
    await setCrop(1, 1, 119, 79); // Reaches the original right/bottom edges; output keeps the 0.75 scale.
    await showTool('Finetune');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('89 × 59');
    await showTool('Resize');
    await restoreSize();
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('119 × 79');
    await showTool('Annotate');
    await drawLine(root, 119, 79);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await showTool('Crop');
    await showTool('Finetune');
    expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
    await showTool('Crop');
    await setCrop(2, 2, 118, 78);
    await showTool('Finetune');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('118 × 78');
    expect(root.querySelector('[data-message]')!.getAttribute('data-kind')).toBe('info');
    const png = await exportPixels();
    expect([png.width, png.height]).toEqual([118, 78]);
    expect(png.pixel(10, 10)).toEqual([80, 90, 100, 255]);
    await undoTimes(4);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('119 × 79');
  });

  it('crops rotated/flipped image content and annotations with matching preview/PNG pixels and an undo step per field', async () => {
    const { root } = await fixture();
    await open(await quadrantFile());
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('quadrants.png');
    await showTool('Crop');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    await showTool('Annotate');
    await drawRectangle(root, 480, 120);
    const list = annotationState(root);
    const id = list.selectedId;
    const original = await exportPixels();
    function region(png: Awaited<ReturnType<typeof exportPixels>>, x: number, y: number, width: number, height: number) {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let row = 0; row < height; row++) {
        const start = ((y + row) * png.width + x) * 4;
        pixels.set(png.pixels.subarray(start, start + width * 4), row * width * 4);
      }
      return pixels;
    }
    await showTool('Crop');
    await setCrop(20, 10, 240, 80);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('240 × 80'); // Applied without leaving Crop.
    expect(root.querySelector<HTMLButtonElement>('[data-export]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(false);
    await showTool('Finetune');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('240 × 80');
    expect(list.selectedId).toBe(id);
    const cropped = await exportPixels();
    expect([cropped.width, cropped.height]).toEqual([240, 80]);
    expect(cropped.pixels).toEqual(region(original, 20, 10, 240, 80));
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const left = (canvas.width - 240) / 2;
    const top = (canvas.height - 80) / 2;
    await expect.poll(() => Array.from(canvas.getContext('2d')!.getImageData(left + 130, top + 40, 1, 1).data)).toEqual(cropped.pixel(130, 40));
    const outline = root.querySelector<SVGPathElement>('[data-outline] path')!;
    // The sidebar can leave a fractional CSS width; backing pixels are rounded.
    await showTool('Annotate');
    const cssLeft = (canvas.getBoundingClientRect().width - 240) / 2;
    await expect.poll(() => outline.getBoundingClientRect().left - canvas.getBoundingClientRect().left).toBeCloseTo(cssLeft + 124 - clearance());
    // A second crop is placed over the whole oriented image, through the same source mapping.
    await showTool('Crop');
    expect(cropValues(root)).toEqual([20, 10, 240, 80]);
    await setCrop(30, 30, 100, 40);
    await showTool('Finetune');
    expect((await exportPixels()).pixels).toEqual(region(cropped, 10, 20, 100, 40));
    await undoTimes(4);
    expect((await exportPixels()).pixels).toEqual(cropped.pixels);
    await undoTimes(4);
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    for (let step = 0; step < 4; step++) await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(cropped.pixels);
    await undoTimes(5);
    expect(list.count).toBe(0); // Only the annotation edit preceded the crop.
  });

  it('preserves selection and unchanged-crop redo, applies crops at once, and starts afresh on replacement', async () => {
    const { root } = await fixture();
    await open(await imageFile('crop-cancel.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('crop-cancel.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const list = annotationState(root);
    const id = list.selectedId;
    await drawLine(root);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    list.select(id);
    await showTool('Crop');
    await showTool('Finetune'); // An unchanged visit must preserve redo and selection.
    expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
    expect(list.selectedId).toBe(id);
    await showTool('Crop');
    await setCrop(10, 5, 80, 50);
    await showTool('Annotate');
    expect(root.querySelector('[data-image-info]')!.textContent).toContain('80 × 50');
    expect(list.selectedId).toBe(id);
    await undoTimes(4);
    expect(root.querySelector('[data-image-info]')!.textContent).toContain('120 × 80');
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect(list.count).toBe(1);
    await showTool('Crop');
    await setCrop(10, 5, 80, 50);
    await open(await imageFile('fresh.png', 90, 60));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('fresh.png · 90 × 60');
    // The replacement starts Crop afresh over the whole new image, with its own history.
    expect(root.querySelector('[data-crop-overlay]')!.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    expect(Array.from(root.querySelectorAll<HTMLInputElement>('[data-crop-field]'), input => input.valueAsNumber)).toEqual([0, 0, 90, 60]);
  });

  it('moves and resizes crops at zoom/density, bounds them to image pixels, and cancels a gesture before remapping', async () => {
    const { root, dispose } = await fixture();
    await open(await imageFile('crop-pointer.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('crop-pointer.png');
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const values = () => Array.from(root.querySelectorAll<HTMLInputElement>('[data-crop-field]'), input => input.valueAsNumber);
    const corner = (name: string) => {
      const box = root.querySelector(`[data-crop-corner="${name}"] ellipse:last-child`)!.getBoundingClientRect();
      const target = canvas.getBoundingClientRect();
      return { x: box.left + box.width / 2 - target.left, y: box.top + box.height / 2 - target.top };
    };
    try {
      await commands.demoDensity(2);
      await expect.poll(() => canvas.width).toBe(Math.round(canvas.getBoundingClientRect().width * 2));
      await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
      await showTool('Crop');
      await showTool('Crop');
      let start = corner('se');
      expect(root.querySelector('[data-crop-corner="se"] ellipse:last-child')!.getBoundingClientRect().width).toBeCloseTo(10);
      await commands.demoPointer('down', start.x + 3, start.y + 3); // Preserve the grab offset.
      await commands.demoPointer('move', start.x - 37, start.y - 17);
      expect(values()).toEqual([0, 0, 100, 70]);
      await commands.demoPointer('up', start.x - 57, start.y - 27);
      expect(values()).toEqual([0, 0, 90, 65]);
      const nw = corner('nw');
      // Grab the frame away from its center, where the Center crop button sits.
      start = { x: nw.x + 30, y: nw.y + 20 };
      await commands.demoPointer('down', start.x, start.y);
      await commands.demoPointer('up', start.x + 200, start.y + 100);
      expect(values()).toEqual([30, 15, 90, 65]);
      start = corner('nw');
      await commands.demoPointer('down', start.x, start.y);
      await commands.demoPointer('up', start.x + 300, start.y + 200);
      expect(values()).toEqual([119, 79, 1, 1]);
      await setCrop(0, 0, 90, 65);
      // Width/height expand only into available pixels at the current position.
      await setCrop(0, 0, 120, 80);
      start = corner('se');
      await commands.demoPointer('down', start.x, start.y);
      await commands.demoPointer('move', start.x - 20, start.y - 20);
      expect(values()).toEqual([0, 0, 110, 70]);
      const zoom = root.querySelector<HTMLSelectElement>('[data-zoom]')!;
      zoom.value = '1';
      zoom.dispatchEvent(new Event('change'));
      await commands.demoPointer('up', start.x - 40, start.y - 40);
      expect(values()).toEqual([0, 0, 120, 80]);
      start = corner('se');
      await commands.demoPointer('down', start.x, start.y);
      await commands.demoPointer('move', start.x - 10, start.y - 10);
      await commands.demoDensity(3);
      await expect.poll(() => canvas.width).toBe(Math.round(canvas.getBoundingClientRect().width * 3));
      expect(values()).toEqual([0, 0, 120, 80]);
      await commands.demoPointer('up', start.x - 30, start.y - 30);
      expect(values()).toEqual([0, 0, 120, 80]);
      // Canceled gestures add no history: one undo returns to the previous applied crop.
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      expect(values()).toEqual([0, 0, 120, 1]);
    } finally { dispose(); await commands.demoDensity(1); }
  });

  it('rotates and flips along displayed axes with identical preview/PNG semantics and one history step per action', async () => {
    const { root } = await fixture();
    await open(await quadrantFile());
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('quadrants.png');
    const red = [240, 30, 20, 255];
    const green = [20, 180, 40, 255];
    const blue = [20, 60, 220, 255];
    const gold = [230, 180, 10, 255];
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    async function check(width: number, height: number, colors: number[][]) {
      expect(root.querySelector('[data-image-info]')?.textContent).toContain(`${width} × ${height}`);
      const scale = Math.min((canvas.getBoundingClientRect().width - 48) / width, (canvas.getBoundingClientRect().height - 48) / height, 1);
      const points = [[10, 10], [width - 11, 10], [10, height - 11], [width - 11, height - 11]];
      await expect.poll(() => points.map(([x, y]) => Array.from(canvas.getContext('2d')!.getImageData(
        Math.round((canvas.width - width * scale) / 2 + x! * scale),
        Math.round((canvas.height - height * scale) / 2 + y! * scale), 1, 1,
      ).data))).toEqual(colors);
      const png = await exportPixels();
      expect([png.width, png.height]).toEqual([width, height]);
      expect(points.map(([x, y]) => png.pixel(x!, y!))).toEqual(colors);
      return png;
    }
    const original = await check(120, 480, [red, green, blue, gold]);
    await showTool('Crop');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    await check(480, 120, [blue, red, gold, green]);
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    await check(480, 120, [red, blue, green, gold]);
    await page.getByRole('button', { name: 'Flip vertical', exact: true }).click();
    await check(480, 120, [green, gold, red, blue]);
    await page.getByRole('button', { name: 'Rotate left', exact: true }).click();
    const final = await check(120, 480, [gold, blue, green, red]);
    for (let index = 0; index < 4; index++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    expect((await check(120, 480, [red, green, blue, gold])).pixels).toEqual(original.pixels);
    for (let index = 0; index < 4; index++) await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(final.pixels);
    for (let index = 0; index < 4; index++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Rotate left', exact: true }).click();
    await check(480, 120, [green, gold, red, blue]);
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    expect((await check(120, 480, [red, green, blue, gold])).pixels).toEqual(original.pixels);
  });

  it('anchors annotations and their selection to rotated/flipped content and keeps dragging usable', async () => {
    const { root } = await fixture();
    await open(await imageFile('anchored.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('anchored.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const list = annotationState(root);
    const id = list.selectedId;
    const left = (canvas.getBoundingClientRect().width - 120) / 2;
    const top = (canvas.getBoundingClientRect().height - 80) / 2;
    await commands.demoPointer('down', left + 60, top + 40);
    // Rotate and flip, on the crop bar and in the panel, wait for the drag to end.
    expect(Array.from(root.querySelectorAll<HTMLButtonElement>('[data-orientation]')).every(button => button.disabled)).toBe(true);
    await commands.demoPointer('up', left + 72, top + 48);
    await showTool('Crop');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    await showTool('Annotate');
    const outputLeft = (canvas.getBoundingClientRect().width - 80) / 2;
    const outputTop = (canvas.getBoundingClientRect().height - 120) / 2;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 16 - clearance());
    expect(path.getBoundingClientRect().width).toBeCloseTo(32 + 2 * clearance());
    expect((await exportPixels()).pixel(19, 90)[1]).toBeGreaterThan(110);
    await showTool('Crop');
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    await showTool('Annotate');
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 32 - clearance());
    const flipped = await exportPixels();
    expect(flipped.pixel(60, 90)[1]).toBeGreaterThan(110);
    expect(flipped.pixel(20, 40)).toEqual([80, 90, 100, 255]);
    expect(list.selectedId).toBe(id);
    await commands.demoPointer('down', outputLeft + 48, outputTop + 72);
    await commands.demoPointer('up', outputLeft + 56, outputTop + 84);
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 40 - clearance());
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 32 - clearance());
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 16 - clearance());
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(left + 48 - clearance());
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('120 × 80');
  });

  it('opens a real file, drags an annotation with undo/redo, and downloads full-size PNG pixels independently of zoom', async () => {
    const { root } = await fixture();
    await open(await imageFile('small.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('small.png · 120 × 80');
    await showTool('Annotate');
    await drawRectangle(root);
    const list = annotationState(root);
    expect(list.count).toBe(1);
    expect(list.selectedId).not.toBe('');
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('1');
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const left = (canvas.getBoundingClientRect().width - 120) / 2;
    const top = (canvas.getBoundingClientRect().height - 80) / 2;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(left + 36 - clearance());
    await commands.demoPointer('down', left + 60, top + 40);
    await commands.demoPointer('move', left + 68, top + 46);
    await expect.poll(outlineLeft).toBeCloseTo(left + 44 - clearance());
    await commands.demoPointer('up', left + 72, top + 48);
    await expect.poll(outlineLeft).toBeCloseTo(left + 48 - clearance());
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(left + 36 - clearance());
    const beforeMove = await exportPixels();
    const painted = beforeMove.pixel(40, 40);
    expect(painted[1]).toBeGreaterThan(110); // Translucent green fill, allowing native alpha rounding.
    expect(painted[3]).toBe(255);
    expect(beforeMove.pixel(90, 48)).toEqual([80, 90, 100, 255]);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
    await expect.poll(outlineLeft).toBeCloseTo(canvas.getBoundingClientRect().width / 2 - 24 - clearance(2));
    const moved = await exportPixels();
    expect([moved.name, moved.width, moved.height]).toEqual(['small-edited.png', 120, 80]);
    expect(moved.pixel(40, 40)).toEqual([80, 90, 100, 255]);
    expect(moved.pixel(90, 48)).toEqual(painted);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.count).toBe(0); // A drag was exactly one history step.
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    await expect.poll(() => root.querySelector('[data-outline]')!.getAttribute('visibility')).toBe('hidden');
  });

  it('keeps selection feedback aligned after resizing and out of PNG pixels and history', async () => {
    const { root } = await fixture();
    await open(await imageFile('selection.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('selection.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const outline = root.querySelector('[data-outline]')!;
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    const selected = await exportPixels();
    await commands.demoPointer('down', 10, 10);
    await commands.demoPointer('up', 10, 10);
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
    const unselected = await exportPixels();
    expect(unselected.pixels).toEqual(selected.pixels);
    const list = annotationState(root);
    list.first();
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    (root.host as HTMLElement).style.width = '1000px';
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    await expect.poll(() => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left).toBeCloseTo(canvas.getBoundingClientRect().width / 2 - 24 - clearance());
    await page.getByRole('button', { name: 'Remove selected', exact: true }).click();
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.count).toBe(1);
    expect(outline.getAttribute('visibility')).toBe('hidden');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.count).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
  });

  it('preserves edits after decode failure and starts fresh when the same file is reopened', async () => {
    const { root } = await fixture();
    const file = await imageFile('same.png');
    await open(file);
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('same.png');
    await showTool('Annotate');
    await drawLine(root);
    const outline = root.querySelector('[data-outline]')!;
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    await open(new File(['invalid'], 'broken.png', { type: 'image/png' }));
    await expect.poll(() => root.querySelector('[data-message]')?.textContent).toContain('Could not open broken.png');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('same.png');
    expect(annotationState(root).count).toBe(1);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(false);
    expect(outline.getAttribute('visibility')).toBe('visible');
    await open(file);
    await expect.poll(() => annotationState(root).count).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-delete]')!.disabled).toBe(true);
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
  });

  it('resizes at zoom and high density, cancels on zoom changes, and lets clicks pass through hidden handles', async () => {
    const { root, dispose } = await fixture();
    await open(await imageFile('resize.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('resize.png');
    await showTool('Annotate');
    await drawRectangle(root);
    const list = annotationState(root);
    const rectangleId = list.selectedId;
    const handles = root.querySelector('[data-resize-handles]')!;
    const handle = root.querySelector<SVGEllipseElement>('[data-resize-corner="se"] ellipse:last-child')!;
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const corner = () => {
      const box = handle.getBoundingClientRect();
      const canvasBox = canvas.getBoundingClientRect();
      return { x: box.left + box.width / 2 - canvasBox.left, y: box.top + box.height / 2 - canvasBox.top };
    };
    try {
      await commands.demoDensity(2);
      await expect.poll(() => canvas.width).toBe(Math.round(canvas.getBoundingClientRect().width * 2));
      await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
      // At 200% zoom the 1px stroke is 2 CSS px wide.
      await expect.poll(() => corner().x).toBeCloseTo(canvas.getBoundingClientRect().width / 2 + 48 + clearance(2));
      const start = corner();
      expect(handle.getBoundingClientRect().width).toBeCloseTo(10);
      await commands.demoPointer('down', start.x, start.y);
      await commands.demoPointer('move', start.x + 12, start.y + 8);
      await expect.poll(() => corner().x).toBeCloseTo(start.x + 12);
      // Changing the viewport aborts the draft before the coordinate mapping changes.
      const zoom = root.querySelector<HTMLSelectElement>('[data-zoom]')!;
      zoom.value = '1';
      zoom.dispatchEvent(new Event('change'));
      await commands.demoPointer('up', start.x + 12, start.y + 8);
      await expect.poll(() => corner().x).toBeCloseTo(canvas.getBoundingClientRect().width / 2 + 24 + clearance());
      const original = corner();
      await commands.demoPointer('down', original.x, original.y);
      await commands.demoPointer('up', original.x + 12, original.y + 8);
      const resized = await exportPixels();
      expect(resized.pixel(90, 60)[1]).toBeGreaterThan(110);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect.poll(() => corner().x).toBeCloseTo(canvas.getBoundingClientRect().width / 2 + 24 + clearance());
      await drawLine(root);
      await expect.poll(() => handles.getAttribute('visibility')).toBe('hidden');
      const nw = root.querySelector<SVGEllipseElement>('[data-resize-corner="nw"] ellipse:last-child')!.getBoundingClientRect();
      const box = canvas.getBoundingClientRect();
      // Click the rectangle's own corner, inside the hidden handle's hit area.
      const x = nw.left + nw.width / 2 - box.left + clearance(), y = nw.top + nw.height / 2 - box.top + clearance();
      await commands.demoPointer('down', x, y);
      await commands.demoPointer('up', x, y);
      expect(list.selectedId).toBe(rectangleId);
    } finally {
      dispose();
      await commands.demoDensity(1);
    }
  });

  it('lets the latest file win and closes stale or unmounted decodes', async () => {
    const { root, dispose } = await fixture();
    const first = await createImageBitmap(source(20, 10));
    const second = await createImageBitmap(source(30, 15));
    const late = await createImageBitmap(source(40, 20));
    cleanup.push(() => { first.close(); second.close(); late.close(); });
    const firstClosed = vi.spyOn(first, 'close');
    const secondClosed = vi.spyOn(second, 'close');
    const lateClosed = vi.spyOn(late, 'close');
    const pending = new Map<string, (bitmap: ImageBitmap) => void>();
    const decode = globalThis.createImageBitmap.bind(globalThis);
    vi.spyOn(globalThis, 'createImageBitmap').mockImplementation((value) => value instanceof File ? new Promise((resolve) => { pending.set(value.name, resolve); }) : decode(value));
    await open(new File(['first'], 'first.png'));
    await open(new File(['second'], 'second.png'));
    pending.get('second.png')!(second);
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('second.png · 30 × 15');
    pending.get('first.png')!(first);
    await expect.poll(() => firstClosed.mock.calls.length).toBe(1);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('second.png');
    await open(new File(['late'], 'late.png'));
    dispose();
    expect(secondClosed).toHaveBeenCalledOnce();
    pending.get('late.png')!(late);
    await expect.poll(() => lateClosed.mock.calls.length).toBe(1);
    expect(root.childElementCount).toBe(0);
  });

  it('keeps an exporting source open through replacement and teardown until encoding settles', async () => {
    const { root, dispose } = await fixture();
    const bitmap = await createImageBitmap(source(120, 80));
    cleanup.push(() => bitmap.close());
    const closed = vi.spyOn(bitmap, 'close');
    const decode = globalThis.createImageBitmap.bind(globalThis);
    vi.spyOn(globalThis, 'createImageBitmap').mockImplementation((value) => value instanceof File && value.name === 'export.png' ? Promise.resolve(bitmap) : decode(value));
    await open(await imageFile('export.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('export.png');
    const encode = OffscreenCanvas.prototype.convertToBlob;
    let finish: (() => void) | undefined;
    vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockImplementation(function (this: OffscreenCanvas, options) {
      const encoded = encode.call(this, options);
      return new Promise((resolve, reject) => { finish = () => { void encoded.then(resolve, reject); }; });
    });
    root.querySelector<HTMLButtonElement>('[data-export]')!.click();
    expect(finish).toBeDefined();
    await open(await imageFile('replacement.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('replacement.png');
    expect(closed).not.toHaveBeenCalled();
    dispose();
    expect(closed).not.toHaveBeenCalled();
    finish!();
    await expect.poll(() => closed.mock.calls.length).toBe(1);
  });

  it('resizes for a new display density and cancels a drag without adding history', async () => {
    const { root, dispose } = await fixture();
    await open(await imageFile('density.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('density.png');
    await showTool('Annotate');
    await drawRectangle(root);
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('1');
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    // Use exact display dimensions; fractional widths are rounded only for backing pixels.
    const width = canvas.getBoundingClientRect().width;
    const height = canvas.getBoundingClientRect().height;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(width / 2 - 24 - clearance());
    await commands.demoPointer('down', width / 2, height / 2);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    try {
      await commands.demoDensity(2);
      await expect.poll(() => window.devicePixelRatio).toBe(2);
      await expect.poll(() => canvas.width).toBe(Math.round(width * 2));
      expect(canvas.getBoundingClientRect().width).toBe(width);
      expect(canvas.height).toBe(Math.round(height * 2));
      await expect.poll(outlineLeft).toBeCloseTo(width / 2 - 24 - clearance());
      expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(false);
      await commands.demoPointer('up', width / 2 + 12, height / 2 + 8);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      expect(annotationState(root).count).toBe(0);
      await commands.demoDensity(3);
      await expect.poll(() => canvas.width).toBe(Math.round(width * 3));
    } finally {
      dispose();
      await commands.demoDensity(1);
    }
  });
});
