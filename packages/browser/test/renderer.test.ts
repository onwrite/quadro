import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createImageDocument,
  createImageHistory,
  addAnnotation,
  identityMatrix,
  multiplyMatrices,
  planImageTransform,
  scaleMatrix,
  translationMatrix,
  updateImageGeometry,
  updateImageAdjustments,
} from '@image-editor/core';
import { createCanvasRenderer } from '../src/index.js';
import type { CanvasTarget } from '../src/index.js';

const red = [255, 0, 0, 255];
const green = [0, 255, 0, 255];
const blue = [0, 0, 255, 255];
const yellow = [255, 255, 0, 255];
const magenta = [255, 0, 255, 255];
const cyan = [0, 255, 255, 255];
const originalPixels = [red, green, blue, yellow, magenta, cyan];
const cleanup: (() => void)[] = [];

afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.unstubAllGlobals();
});

function canvas(width: number, height: number): HTMLCanvasElement {
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  return target;
}

function pixels(target: CanvasTarget): number[][] {
  const context = 'convertToBlob' in target
    ? target.getContext('2d')
    : target.getContext('2d');
  if (context === null) throw new Error('Test requires Canvas 2D.');
  const data = context.getImageData(0, 0, target.width, target.height).data;
  const result: number[][] = [];
  for (let offset = 0; offset < data.length; offset += 4) {
    result.push(Array.from(data.slice(offset, offset + 4)));
  }
  return result;
}

async function fixture(width = 3, height = 2, colors = originalPixels) {
  const source = canvas(width, height);
  const context = source.getContext('2d');
  if (context === null) throw new Error('Test requires Canvas 2D.');
  context.putImageData(new ImageData(new Uint8ClampedArray(colors.flat()), width, height), 0, 0);
  const bitmap = await createImageBitmap(source);
  const renderer = createCanvasRenderer('original', bitmap);
  cleanup.push(() => bitmap.close(), () => renderer.dispose());
  return { bitmap, renderer, state: createImageDocument({ id: 'original', width, height }) };
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const target = canvas(bitmap.width, bitmap.height);
    target.getContext('2d')!.drawImage(bitmap, 0, 0);
    return target;
  } finally {
    bitmap.close();
  }
}

describe('Canvas renderer pixels', () => {
  it.each([false, true])('adjusts source RGB without changing alpha, annotations, or the original (HTML-only buffers: %s)', async htmlOnly => {
    const colors = [[60, 120, 180, 255], [200, 100, 40, 255], [100, 150, 200, 128], [0, 0, 0, 0], [240, 240, 240, 255], [85, 101, 171, 255]];
    const { bitmap, renderer, state } = await fixture(3, 2, colors);
    if (htmlOnly) vi.stubGlobal('OffscreenCanvas', undefined);
    const target = canvas(3, 2);
    const original = canvas(3, 2);
    original.getContext('2d')!.drawImage(bitmap, 0, 0);
    const sourcePixels = pixels(original);
    for (const [brightness, contrast, saturation, expected] of [
      [0.5, 1, 1, [49, 101, 152, 255]], [2, 1, 1, [71, 141, 210, 255]],
      [0, 1, 1, [36, 76, 116, 255]], [0.5, 1, 1, [49, 101, 152, 255]], [1, 1, 1, colors[0]!],
      [1, 0, 1, [128, 128, 128, 255]], [1, 0.5, 1, [94, 124, 154, 255]],
      [1, 2, 1, [0, 112, 232, 255]], [1, 1, 1, colors[0]!],
      [0.5, 2, 1, [0, 74, 177, 255]],
      [1, 1, 0, [112, 112, 112, 255]], [1, 1, 0.5, [86, 116, 146, 255]],
      [1, 1, 2, [8, 128, 248, 255]], [1, 1, 1, colors[0]!],
      [0.5, 2, 0, [59, 59, 59, 255]],
      [1, 2, 0.5, [44, 104, 164, 255]], // Saturation can recover out-of-range contrast channels before final clipping.
    ] as const) {
      const edited = updateImageAdjustments(state, { brightness, contrast, saturation });
      const saved = JSON.stringify(edited);
      renderer.render(target, edited);
      expect(pixels(target)[0]).toEqual(expected);
      expect(pixels(target).map(pixel => pixel[3])).toEqual(sourcePixels.map(pixel => pixel[3]));
      // Compare equivalent native PNG round trips. Firefox can quantize translucent
      // RGB during PNG encoding/decoding, even for an unedited canvas.
      const nativePng = await new Promise<Blob>((resolve, reject) => target.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Native PNG encoding failed.')), 'image/png',
      ));
      expect(pixels(await decode(await renderer.exportPng(edited)))).toEqual(pixels(await decode(nativePng)));
      expect(JSON.stringify(edited)).toBe(saved);
    }
    renderer.render(target, updateImageAdjustments(state, { brightness: 2, contrast: 0.5 }));
    expect(pixels(target)[1]).toEqual([177, 121, 87, 255]);
    renderer.render(target, updateImageAdjustments(state, { brightness: 1.5, contrast: 2 }));
    expect(pixels(target)[5]).toEqual([59, 94, 246, 255]); // Contrast receives fractional brightness results.
    renderer.render(target, updateImageAdjustments(state, { brightness: 2, contrast: 0.5, saturation: 2 }));
    expect(pixels(target)[1]).toEqual([224, 111, 44, 255]);
    const legacy = JSON.parse(JSON.stringify(updateImageAdjustments(state, { brightness: 0.5 })));
    Reflect.deleteProperty(legacy.adjustments, 'saturation');
    renderer.render(target, legacy);
    expect(pixels(target)[0]).toEqual([49, 101, 152, 255]);
    Reflect.deleteProperty(legacy.adjustments, 'contrast');
    renderer.render(target, legacy);
    expect(pixels(target)[0]).toEqual([49, 101, 152, 255]);
    const annotated = addAnnotation(updateImageAdjustments(state, { brightness: 0, contrast: 0, saturation: 0 }), {
      type: 'rectangle', id: 'paint', rect: { x: 1, y: 0, width: 1, height: 1 }, transform: identityMatrix(),
      opacity: 1, fill: { r: 25, g: 50, b: 75, a: 1 }, stroke: null,
    });
    renderer.render(target, annotated);
    expect(pixels(target)[1]).toEqual([25, 50, 75, 255]);
    original.getContext('2d')!.clearRect(0, 0, 3, 2);
    original.getContext('2d')!.drawImage(bitmap, 0, 0);
    expect(pixels(original)).toEqual(sourcePixels);
    expect(state.adjustments.brightness).toBe(1);
  });

  it('keeps brightness ramps ordered, neutral, and detailed at both extremes and restores exact neutral pixels', async () => {
    const ramp = Array.from({ length: 256 }, (_, value) => [value, value, value, 255]);
    const { renderer, state } = await fixture(256, 1, ramp);
    const target = canvas(256, 1);
    for (const brightness of [0, 0.3, 1, 1.7, 2, 1]) {
      renderer.render(target, updateImageAdjustments(state, { brightness }));
      const output = pixels(target);
      expect(output[0]).toEqual([0, 0, 0, 255]);
      expect(output[255]).toEqual([255, 255, 255, 255]);
      const values = output.map(pixel => pixel[0]!);
      expect(new Set(values).size).toBeGreaterThan(200);
      for (let value = 1; value < output.length; value++) {
        const [r, g, b, a] = output[value]!;
        expect([g, b, a]).toEqual([r, r, 255]);
        expect(r).toBeGreaterThanOrEqual(values[value - 1]!);
        if (brightness < 1) expect(r).toBeLessThanOrEqual(value);
        if (brightness > 1) expect(r).toBeGreaterThanOrEqual(value);
      }
      if (brightness === 1) expect(output).toEqual(ramp);
    }
  });

  it('preserves linear RGB proportions and distinct saturated tones through brightness changes', async () => {
    const colors = [[220, 40, 20, 255], [230, 42, 21, 255], [240, 44, 22, 255]];
    const { renderer, state } = await fixture(3, 1, colors);
    const target = canvas(3, 1);
    const proportions = (pixel: number[]) => {
      const rgb = pixel.slice(0, 3).map(channel => {
        const v = channel / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      const sum = rgb.reduce((a, b) => a + b);
      return rgb.map(channel => channel / sum);
    };
    for (const brightness of [0, 0.3, 1.5, 2]) {
      renderer.render(target, updateImageAdjustments(state, { brightness }));
      const output = pixels(target);
      for (let index = 0; index < output.length; index++) {
        const actual = output[index]!;
        expect(actual[0]).toBeLessThan(255);
        if (index > 0) expect(actual[0]).toBeGreaterThan(output[index - 1]![0]!);
        const expected = proportions(colors[index]!);
        for (const [channel, value] of proportions(actual).entries()) {
          expect(Math.abs(value - expected[channel]!)).toBeLessThan(0.005);
        }
      }
    }
  });

  it('uses weighted RGB grayscale and preserves neutral gray at higher saturation', async () => {
    const gray = [128, 128, 128, 255];
    const { renderer, state } = await fixture(4, 1, [red, green, blue, gray]);
    const target = canvas(4, 1);
    renderer.render(target, updateImageAdjustments(state, { saturation: 0 }));
    expect(pixels(target)).toEqual([[54, 54, 54, 255], [182, 182, 182, 255], [18, 18, 18, 255], gray]);
    renderer.render(target, updateImageAdjustments(state, { saturation: 2 }));
    expect(pixels(target)).toEqual([red, green, blue, gray]);
  });

  it('uses the same adjusted source before crop, flips, rotation, resizing, and viewport mapping', async () => {
    const { renderer, state } = await fixture();
    const edited = updateImageAdjustments(updateImageGeometry(state, {
      crop: { x: 1, y: 0, width: 2, height: 2 }, flipX: true, rotation: Math.PI / 2,
      outputSize: { width: 4, height: 4 },
    }), { brightness: 0.5 });
    const expected = [[0, 246, 246, 255], [0, 0, 211, 255], [222, 0, 222, 255], [0, 243, 0, 255]];
    const target = canvas(4, 4);
    renderer.render(target, edited, { imageSmoothingEnabled: false });
    const row = (a: number[], b: number[]) => [a, a, b, b];
    expect(pixels(target)).toEqual([...row(expected[0]!, expected[1]!), ...row(expected[0]!, expected[1]!),
      ...row(expected[2]!, expected[3]!), ...row(expected[2]!, expected[3]!)]);
    const preview = canvas(8, 8);
    renderer.render(preview, edited, { outputToCanvas: translationMatrix(2, 2) });
    const exported = await decode(await renderer.exportPng(edited));
    expect(pixels(preview)[18]).toEqual(pixels(exported)[0]);
    expect(pixels(preview)[45]).toEqual(pixels(exported)[15]);
  });

  it.each([false, true])('replaces prior clip, transform, alpha, and effects (reset unavailable: %s)', async (withoutReset) => {
    const { bitmap, renderer, state } = await fixture();
    const saved = JSON.stringify(state);
    const target = canvas(3, 2);
    const context = target.getContext('2d')!;
    if (withoutReset) Object.defineProperty(context, 'reset', { value: undefined });
    context.fillRect(0, 0, 3, 2);
    context.save();
    context.beginPath();
    context.rect(0, 0, 0, 0);
    context.clip();
    context.scale(5, 5);
    context.globalAlpha = 0.2;
    context.globalCompositeOperation = 'difference';
    context.filter = 'grayscale(1)';
    renderer.render(target, state);
    expect(pixels(target)).toEqual(originalPixels);
    const original = canvas(3, 2);
    original.getContext('2d')!.drawImage(bitmap, 0, 0);
    expect(pixels(original)).toEqual(originalPixels);
    expect(JSON.stringify(state)).toBe(saved);
  });

  it.each([
    { geometry: { rotation: Math.PI / 2 }, width: 2, height: 3, colors: [yellow, red, magenta, green, cyan, blue] },
    { geometry: { flipX: true }, width: 3, height: 2, colors: [blue, green, red, cyan, magenta, yellow] },
    { geometry: { flipY: true }, width: 3, height: 2, colors: [yellow, magenta, cyan, red, green, blue] },
    { geometry: { crop: { x: 1, y: 0, width: 2, height: 2 } }, width: 2, height: 2, colors: [green, blue, magenta, cyan] },
    { geometry: { crop: { x: 1, y: 0, width: 2, height: 2 }, flipX: true, rotation: Math.PI / 2 }, width: 2, height: 2, colors: [cyan, blue, magenta, green] },
  ])('renders crop/flip/rotation order as exact pixels: $geometry', async ({ geometry, width, height, colors }) => {
    const { renderer, state } = await fixture();
    const target = canvas(width, height);
    renderer.render(target, updateImageGeometry(state, geometry), { imageSmoothingEnabled: false });
    expect(pixels(target)).toEqual(colors);
  });

  it('resizes with predictable nearest-neighbor pixels when smoothing is disabled', async () => {
    const { renderer, state } = await fixture();
    const target = new OffscreenCanvas(6, 4);
    renderer.render(target, updateImageGeometry(state, { outputSize: { width: 6, height: 4 } }), {
      imageSmoothingEnabled: false,
    });
    const top = [red, red, green, green, blue, blue];
    const bottom = [yellow, yellow, magenta, magenta, cyan, cyan];
    expect(pixels(target)).toEqual([...top, ...top, ...bottom, ...bottom]);
  });

  it('isolates cropped pixels before smoothing and arbitrary rotation', async () => {
    const colors = Array.from({ length: 25 }, (_, index) => {
      const x = index % 5;
      const y = Math.floor(index / 5);
      return x > 0 && x < 4 && y > 0 && y < 4 ? green : magenta;
    });
    const { renderer, state } = await fixture(5, 5, colors);
    const cropped = updateImageGeometry(state, { crop: { x: 1, y: 1, width: 3, height: 3 } });
    for (const edited of [
      updateImageGeometry(cropped, { outputSize: { width: 32, height: 32 } }),
      updateImageGeometry(cropped, { rotation: Math.PI / 4 }),
    ]) {
      const { outputSize } = planImageTransform(edited);
      const target = canvas(outputSize.width, outputSize.height);
      renderer.render(target, edited);
      const visible = pixels(target).filter((pixel) => pixel[3]! > 0);
      expect(visible.length).toBeGreaterThan(0);
      for (const pixel of visible) {
        expect(pixel[0]).toBe(0);
        expect(pixel[2]).toBe(0);
      }
    }
  });

  it('keeps fractional crop coverage without rasterizing the crop edge twice', async () => {
    const { renderer, state } = await fixture(3, 2, Array.from({ length: 6 }, () => red));
    const target = canvas(1, 1);
    renderer.render(target, updateImageGeometry(state, {
      crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 },
    }));
    const pixel = pixels(target)[0]!;
    expect(pixel.slice(0, 3)).toEqual([255, 0, 0]);
    expect(pixel[3]).toBeGreaterThanOrEqual(126);
    expect(pixel[3]).toBeLessThanOrEqual(129);
    for (const target of [canvas(1, 1), new OffscreenCanvas(1, 1)]) {
      renderer.render(target, updateImageGeometry(state, {
        crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 },
      }), { outputToCanvas: translationMatrix(0.25, 0) });
      expect(pixels(target)[0]).toEqual(pixel);
    }
    const exported = await decode(await renderer.exportPng(updateImageGeometry(state, {
      crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 },
    })));
    expect(pixels(exported)[0]).toEqual(pixel);
  });

  it('refreshes prepared pixels when the crop changes', async () => {
    const { renderer, state } = await fixture();
    const target = canvas(1, 1);
    renderer.render(target, updateImageGeometry(state, { crop: { x: 1, y: 0, width: 1, height: 1 } }));
    expect(pixels(target)).toEqual([green]);
    renderer.render(target, updateImageGeometry(state, { crop: { x: 2, y: 1, width: 1, height: 1 } }));
    expect(pixels(target)).toEqual([cyan]);
  });

  it('filters fractional crop edges without transparent fringes, opposite-edge wrapping, or excluded neighbors', async () => {
    const { renderer, state } = await fixture(4, 1, [magenta, red, blue, green]);
    const edited = updateImageGeometry(state, {
      crop: { x: 1.25, y: 0, width: 1.5, height: 1 }, outputSize: { width: 12, height: 8 },
    });
    for (const target of [canvas(12, 8), new OffscreenCanvas(12, 8)]) {
      renderer.render(target, edited);
      const frame = pixels(target);
      for (let row = 0; row < 8; row++) {
        expect(frame[row * 12]).toEqual(red);
        expect(frame[row * 12 + 11]).toEqual(blue);
      }
      expect(frame.every(pixel => pixel[1] === 0 && pixel[3] === 255)).toBe(true);
      expect(pixels(await decode(await renderer.exportPng(edited)))).toEqual(frame);
    }
  });

  it('uses the same image geometry for viewport preview and decoded PNG export', async () => {
    const { renderer, state } = await fixture();
    const edited = updateImageGeometry(state, {
      crop: { x: 1, y: 0, width: 2, height: 2 }, flipX: true, rotation: Math.PI / 2,
    });
    const saved = JSON.stringify(edited);
    const preview = canvas(8, 8);
    const plan = renderer.render(preview, edited, {
      outputToCanvas: multiplyMatrices(translationMatrix(1, 3), scaleMatrix(2)),
      imageSmoothingEnabled: false,
    });
    expect(plan).toEqual(planImageTransform(edited));
    const previewPixels = pixels(preview);
    expect(previewPixels[3 * 8 + 1]).toEqual(cyan);
    expect(previewPixels[3 * 8 + 3]).toEqual(blue);
    expect(previewPixels[5 * 8 + 1]).toEqual(magenta);
    expect(previewPixels[5 * 8 + 3]).toEqual(green);
    expect(previewPixels[0]).toEqual([0, 0, 0, 0]);
    const blob = await renderer.exportPng(edited);
    expect(blob.type).toBe('image/png');
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()).slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const exported = await decode(blob);
    expect([exported.width, exported.height]).toEqual([2, 2]);
    expect(pixels(exported)).toEqual([cyan, blue, magenta, green]);
    expect(JSON.stringify(edited)).toBe(saved);
  });

  it('renders and exports using HTML canvas when OffscreenCanvas is unavailable', async () => {
    const { renderer, state } = await fixture();
    vi.stubGlobal('OffscreenCanvas', undefined);
    const edited = updateImageGeometry(state, { crop: { x: 1, y: 0, width: 2, height: 2 } });
    const exported = await decode(await renderer.exportPng(edited));
    expect(pixels(exported)).toEqual([green, blue, magenta, cyan]);
    await expect(renderer.exportPng(updateImageGeometry(state, {
      outputSize: { width: 2 ** 32 + 1, height: 1 },
    }))).rejects.toThrow(RangeError);
  });

  it('restores rendered geometry across undo and redo', async () => {
    const { renderer, state } = await fixture();
    const history = createImageHistory(state);
    history.commit(updateImageGeometry(history.document, { rotation: Math.PI / 2 }));
    expect(pixels(await decode(await renderer.exportPng(history.document)))).toEqual([yellow, red, magenta, green, cyan, blue]);
    history.undo();
    expect(pixels(await decode(await renderer.exportPng(history.document)))).toEqual(originalPixels);
    history.redo();
    expect(pixels(await decode(await renderer.exportPng(history.document)))).toEqual([yellow, red, magenta, green, cyan, blue]);
  });

  it('rejects invalid source metadata and viewport transforms without clearing a valid frame', async () => {
    const { renderer, state } = await fixture();
    const target = canvas(3, 2);
    renderer.render(target, state);
    expect(() => renderer.render(target, createImageDocument({ id: 'other', width: 3, height: 2 }))).toThrow(RangeError);
    expect(() => renderer.render(target, createImageDocument({ id: 'original', width: 4, height: 2 }))).toThrow(RangeError);
    expect(() => renderer.render(target, state, { outputToCanvas: scaleMatrix(NaN) })).toThrow(RangeError);
    expect(pixels(target)).toEqual(originalPixels);
  });

  it('disposes derived buffers while preserving caller ownership of the bitmap', async () => {
    const { bitmap, renderer, state } = await fixture();
    const target = canvas(3, 2);
    renderer.render(target, state);
    renderer.dispose();
    renderer.dispose();
    expect(() => renderer.render(target, state)).toThrow('disposed');
    await expect(renderer.exportPng(state)).rejects.toThrow('disposed');
    expect(bitmap.width).toBe(3);
    expect(pixels(target)).toEqual(originalPixels);
  });

  it('rejects an externally closed bitmap before changing destination pixels', async () => {
    const { bitmap, renderer, state } = await fixture();
    const target = canvas(3, 2);
    renderer.render(target, state);
    bitmap.close();
    expect(() => renderer.render(target, state)).toThrow(RangeError);
    expect(() => createCanvasRenderer('original', bitmap)).toThrow(RangeError);
    expect(pixels(target)).toEqual(originalPixels);
  });
});
