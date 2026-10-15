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
  async function setCrop(x: number, y: number, width: number, height: number) {
    for (const [label, value] of [['width', width], ['height', height], ['X', x], ['Y', y]] as const) {
      await page.getByLabelText(`Crop ${label}`, { exact: true }).fill(String(value));
    }
    await page.getByLabelText('Crop width', { exact: true }).click(); // Commit the last native input change.
  }

  it('crops rotated/flipped image content and annotations with matching preview/PNG pixels and one undo step', async () => {
    const { root } = await fixture();
    await open(await quadrantFile());
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('quadrants.png');
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    const id = list.value;
    const original = await exportPixels();
    function region(png: Awaited<ReturnType<typeof exportPixels>>, x: number, y: number, width: number, height: number) {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let row = 0; row < height; row++) {
        const start = ((y + row) * png.width + x) * 4;
        pixels.set(png.pixels.subarray(start, start + width * 4), row * width * 4);
      }
      return pixels;
    }
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await setCrop(20, 10, 240, 80);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('480 × 120'); // Draft does not edit the document.
    expect(root.querySelector<HTMLButtonElement>('[data-export]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    await page.getByRole('button', { name: 'Apply crop', exact: true }).click();
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('240 × 80');
    expect(list.value).toBe(id);
    const cropped = await exportPixels();
    expect([cropped.width, cropped.height]).toEqual([240, 80]);
    expect(cropped.pixels).toEqual(region(original, 20, 10, 240, 80));
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const left = (canvas.width - 240) / 2;
    const top = (canvas.height - 80) / 2;
    await expect.poll(() => Array.from(canvas.getContext('2d')!.getImageData(left + 130, top + 40, 1, 1).data)).toEqual(cropped.pixel(130, 40));
    const outline = root.querySelector<SVGPathElement>('[data-outline] path')!;
    await expect.poll(() => outline.getBoundingClientRect().left - canvas.getBoundingClientRect().left).toBeCloseTo(left + 124);
    // A second crop must map through the previous source offset and orientation too.
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await setCrop(10, 20, 100, 40);
    await page.getByRole('button', { name: 'Apply crop', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(region(cropped, 10, 20, 100, 40));
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(cropped.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(original.pixels);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect((await exportPixels()).pixels).toEqual(cropped.pixels);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(list.options.length).toBe(0); // Only the annotation edit preceded the crop.
  });

  it('preserves selection and redo on canceled or unchanged crops and clears drafts when opening another image', async () => {
    const { root } = await fixture();
    await open(await imageFile('crop-cancel.png'));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('crop-cancel.png');
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    const id = list.value;
    await page.getByRole('button', { name: 'Line', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByLabelText('Annotations', { exact: true }).selectOptions(id);
    for (const finish of ['cancel', 'Escape', 'unchanged'] as const) {
      await page.getByRole('button', { name: 'Crop', exact: true }).click();
      if (finish !== 'unchanged') await setCrop(10, 5, 80, 50);
      if (finish === 'cancel') await page.getByRole('button', { name: 'Cancel crop', exact: true }).click();
      else if (finish === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      else await page.getByRole('button', { name: 'Apply crop', exact: true }).click();
      expect(root.querySelector('[data-crop-controls]')!.hasAttribute('hidden')).toBe(true);
      expect(document.activeElement).toBe(root.querySelector('[data-crop]'));
      expect(root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled).toBe(false);
      expect(root.querySelector('[data-image-info]')?.textContent).toContain('120 × 80');
      expect(list.value).toBe(id);
    }
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    expect(list.options.length).toBe(2);
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await setCrop(10, 5, 80, 50);
    await open(await imageFile('fresh.png', 90, 60));
    await expect.poll(() => root.querySelector('[data-image-info]')?.textContent).toContain('fresh.png · 90 × 60');
    expect(root.querySelector('[data-crop-overlay]')!.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    expect(Array.from(root.querySelectorAll<HTMLInputElement>('[data-crop-field]'), input => input.valueAsNumber)).toEqual([0, 0, 90, 60]);
  });

  it('moves and resizes crop drafts at zoom/density, bounds them to image pixels, and cancels a gesture before remapping', async () => {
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
      await expect.poll(() => canvas.width).toBe(canvas.clientWidth * 2);
      await page.getByLabelText('Zoom', { exact: true }).selectOptions('2');
      await page.getByRole('button', { name: 'Crop', exact: true }).click();
      let start = corner('se');
      expect(root.querySelector('[data-crop-corner="se"] ellipse:last-child')!.getBoundingClientRect().width).toBeCloseTo(10);
      await commands.demoPointer('down', start.x + 3, start.y + 3); // Preserve the grab offset.
      await commands.demoPointer('move', start.x - 37, start.y - 17);
      expect(values()).toEqual([0, 0, 100, 70]);
      await commands.demoPointer('up', start.x - 57, start.y - 27);
      expect(values()).toEqual([0, 0, 90, 65]);
      const nw = corner('nw');
      start = { x: nw.x + 90, y: nw.y + 65 };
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
      await expect.poll(() => canvas.width).toBe(canvas.clientWidth * 3);
      expect(values()).toEqual([0, 0, 120, 80]);
      await commands.demoPointer('up', start.x - 30, start.y - 30);
      expect(values()).toEqual([0, 0, 120, 80]);
      await page.getByRole('button', { name: 'Cancel crop', exact: true }).click();
      expect(root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled).toBe(true);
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
      const scale = Math.min((canvas.clientWidth - 48) / width, (canvas.clientHeight - 48) / height, 1);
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
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
    const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
    const path = root.querySelector<SVGPathElement>('[data-outline] path')!;
    const list = root.querySelector<HTMLSelectElement>('[data-annotations]')!;
    const id = list.value;
    const left = (canvas.clientWidth - 120) / 2;
    const top = (canvas.clientHeight - 80) / 2;
    await commands.demoPointer('down', left + 60, top + 40);
    expect(Array.from(root.querySelectorAll<HTMLButtonElement>('[data-orientation]'), button => button.disabled)).toEqual([true, true, true, true]);
    await commands.demoPointer('up', left + 72, top + 48);
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    const outputLeft = (canvas.clientWidth - 80) / 2;
    const outputTop = (canvas.clientHeight - 120) / 2;
    const outlineLeft = () => path.getBoundingClientRect().left - canvas.getBoundingClientRect().left;
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 16);
    expect(path.getBoundingClientRect().width).toBeCloseTo(32);
    expect((await exportPixels()).pixel(19, 90)[1]).toBeGreaterThan(110);
    await page.getByRole('button', { name: 'Flip horizontal', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 32);
    const flipped = await exportPixels();
    expect(flipped.pixel(60, 90)[1]).toBeGreaterThan(110);
    expect(flipped.pixel(20, 40)).toEqual([80, 90, 100, 255]);
    expect(list.value).toBe(id);
    await commands.demoPointer('down', outputLeft + 48, outputTop + 72);
    await commands.demoPointer('up', outputLeft + 56, outputTop + 84);
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 40);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 32);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(outputLeft + 16);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(outlineLeft).toBeCloseTo(left + 48);
    expect(root.querySelector('[data-image-info]')?.textContent).toContain('120 × 80');
  });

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
