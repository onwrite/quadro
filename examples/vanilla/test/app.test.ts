import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands, page } from 'vitest/browser';
import { mountDemo } from '../src/app.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    demoPointer(action: 'down' | 'move' | 'up' | 'release', x?: number, y?: number): Promise<void>;
    demoDensity(density: number): Promise<void>;
    downloadDemo(): Promise<{ name: string; bytes: number[] }>;
  }
}

const cleanup: (() => void)[] = [];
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

async function fixture() {
  const root = document.createElement('div');
  document.body.append(root);
  const dispose = mountDemo(root);
  cleanup.push(() => root.remove(), dispose);
  await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('Dune study');
  return { root, dispose };
}

async function open(file: File): Promise<void> {
  await page.getByLabelText('Open image').upload(file);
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
  it('opens a real file, drags an annotation with undo/redo, and downloads full-size PNG pixels independently of zoom', async () => {
    const { root } = await fixture();
    await open(await imageFile('small.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('small.png · 120 × 80');
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    expect(list.options.length).toBe(1);
    expect(list.selectedIndex).toBe(0);
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('1');
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const left = (canvas.clientWidth - 120) / 2;
    const top = (canvas.clientHeight - 80) / 2;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(left + 36);
    await commands.demoPointer('down', left + 60, top + 40);
    await commands.demoPointer('move', left + 68, top + 46);
    await expect.poll(outlineLeft).toBeCloseTo(left + 44);
    await commands.demoPointer('up', left + 72, top + 48);
    await expect.poll(outlineLeft).toBeCloseTo(left + 48);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(left + 36);
    const beforeMove = await exportPixels();
    const painted = beforeMove.pixel(40, 40);
    expect(painted[1]).toBeGreaterThan(110); // Translucent green fill, allowing native alpha rounding.
    expect(painted[3]).toBe(255);
    expect(beforeMove.pixel(90, 48)).toEqual([80, 90, 100, 255]);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
    await expect.poll(outlineLeft).toBeCloseTo(canvas.clientWidth / 2 - 24);
    const moved = await exportPixels();
    expect([moved.name, moved.width, moved.height]).toEqual(['small-edited.png', 120, 80]);
    expect(moved.pixel(40, 40)).toEqual([80, 90, 100, 255]);
    expect(moved.pixel(90, 48)).toEqual(painted);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.options.length).toBe(0); // A drag was exactly one history step.
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    await expect.poll(() => root.querySelector('[data-outline]')!.getAttribute('visibility')).toBe('hidden');
  });

  it('keeps selection feedback aligned after resizing and out of PNG pixels and history', async () => {
    const { root } = await fixture();
    await open(await imageFile('selection.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('selection.png');
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const outline = root.querySelector('[data-outline]')!;
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    const selected = await exportPixels();
    await commands.demoPointer('down', 10, 10);
    await commands.demoPointer('up', 10, 10);
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
    const unselected = await exportPixels();
    expect(unselected.pixels).toEqual(selected.pixels);
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    await page.getByLabelText('Annotations', { exact: true }).selectOptions(list.options[0]!.value);
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    root.style.width = '1000px';
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    await expect.poll(() => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left).toBeCloseTo(canvas.clientWidth / 2 - 24);
    await page.getByRole('button', { name: 'Remove selected', exact: true }).click();
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.options.length).toBe(1);
    expect(outline.getAttribute('visibility')).toBe('hidden');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.options.length).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
  });

  it('preserves edits after decode failure and starts fresh when the same file is reopened', async () => {
    const { root } = await fixture();
    const file = await imageFile('same.png');
    await open(file);
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('same.png');
    await page.getByRole('button', { name: 'Line', exact: true }).click();
    const outline = root.querySelector('[data-outline]')!;
    await expect.poll(() => outline.getAttribute('visibility')).toBe('visible');
    await open(new File(['invalid'], 'broken.png', { type: 'image/png' }));
    await expect.poll(() => root.querySelector('[data-message]')?.textContent).toContain('Could not open broken.png');
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('same.png');
    expect(root.querySelector<HTMLSelectElement>('[data-annotations]')!.options.length).toBe(1);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(false);
    expect(outline.getAttribute('visibility')).toBe('visible');
    await open(file);
    await expect.poll(() => root.querySelector<HTMLSelectElement>('[data-annotations]')!.options.length).toBe(0);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-delete]')!.disabled).toBe(true);
    await expect.poll(() => outline.getAttribute('visibility')).toBe('hidden');
  });

  it('resizes at zoom and high density, cancels on zoom changes, and lets clicks pass through hidden handles', async () => {
    const { root, dispose } = await fixture();
    await open(await imageFile('resize.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('resize.png');
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    const rectangleId = list.value;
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
      await expect.poll(() => canvas.width).toBe(canvas.clientWidth * 2);
      await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
      await expect.poll(() => corner().x).toBeCloseTo(canvas.clientWidth / 2 + 48);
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
      await expect.poll(() => corner().x).toBeCloseTo(canvas.clientWidth / 2 + 24);
      const original = corner();
      await commands.demoPointer('down', original.x, original.y);
      await commands.demoPointer('up', original.x + 12, original.y + 8);
      const resized = await exportPixels();
      expect(resized.pixel(90, 60)[1]).toBeGreaterThan(110);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect.poll(() => corner().x).toBeCloseTo(canvas.clientWidth / 2 + 24);
      await page.getByRole('button', { name: 'Line', exact: true }).click();
      await expect.poll(() => handles.getAttribute('visibility')).toBe('hidden');
      const nw = root.querySelector<SVGEllipseElement>('[data-resize-corner="nw"] ellipse:last-child')!.getBoundingClientRect();
      const box = canvas.getBoundingClientRect();
      await commands.demoPointer('down', nw.left + nw.width / 2 - box.left, nw.top + nw.height / 2 - box.top);
      await commands.demoPointer('up', nw.left + nw.width / 2 - box.left, nw.top + nw.height / 2 - box.top);
      expect(list.value).toBe(rectangleId);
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
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    await page.getByLabelText('Zoom', { exact: true }).selectOptions('1');
    const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(width / 2 - 24);
    await commands.demoPointer('down', width / 2, height / 2);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    try {
      await commands.demoDensity(2);
      await expect.poll(() => window.devicePixelRatio).toBe(2);
      await expect.poll(() => canvas.width).toBe(width * 2);
      expect(canvas.clientWidth).toBe(width);
      expect(canvas.height).toBe(height * 2);
      await expect.poll(outlineLeft).toBeCloseTo(width / 2 - 24);
      expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(false);
      await commands.demoPointer('up', width / 2 + 12, height / 2 + 8);
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      expect(root.querySelector<HTMLSelectElement>('[data-annotations]')!.options.length).toBe(0);
      await commands.demoDensity(3);
      await expect.poll(() => canvas.width).toBe(width * 3);
    } finally {
      dispose();
      await commands.demoDensity(1);
    }
  });
});
