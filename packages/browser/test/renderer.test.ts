import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createImageDocument,
  createImageHistory,
  addAnnotation,
  identityMatrix,
  imageFilterNames,
  multiplyMatrices,
  planImageTransform,
  scaleMatrix,
  translationMatrix,
  updateImageGeometry,
  updateImageAdjustments,
  updateImageBackground,
  updateImageFilter,
} from '@onwrite/quadro-core';
import { createCanvasRenderer } from '../src/index.js';
import { createInteractiveRenderer } from '../src/renderer.js';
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

// Exact reference conversion for perceptual invariants, independent of encoding tables.
function oklab(pixel: readonly number[]): number[] {
  const [r, g, b] = pixel.slice(0, 3).map(channel => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}

// The ordered dither repeats every 8 pixels along a row, so a one-row ramp stays ordered between
// pixels one period apart; neighbours may differ in their offset by up to one level.
function expectDitheredRamp(values: readonly number[], index: number): void {
  if (index >= 8) expect(values[index]).toBeGreaterThanOrEqual(values[index - 8]!);
  expect(values[index]).toBeGreaterThanOrEqual(values[index - 1]! - 1);
}

describe('Canvas renderer pixels', () => {
  it('applies exposure in linear-light stops with ordered highlights, unchanged alpha, and source-quality PNG parity', async () => {
    const ramp = Array.from({ length: 256 }, (_, value) => [value, value, value, 255]);
    const colors = [...ramp, [200, 100, 40, 255], [100, 150, 200, 128]];
    const { renderer, state, bitmap } = await fixture(colors.length, 1, colors);
    const target = canvas(colors.length, 1);
    const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const encode = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    let previous: number[][] | null = null;
    for (const exposure of [-2, -1, 0, 0.01, 1, 2]) {
      const edited = updateImageAdjustments(state, { exposure });
      renderer.render(target, edited);
      const output = pixels(target);
      if (previous) for (let index = 0; index < 257; index++) expect(output[index]![0]).toBeGreaterThanOrEqual(previous[index]![0]!);
      previous = output;
      expect(output[0]).toEqual([0, 0, 0, 255]);
      expect(output[257]![3]).toBe(128);
      for (let index = 1; index < 256; index++) {
        expectDitheredRamp(output.map(pixel => pixel[0]!), index);
        if (exposure <= 0 || linear(index / 255) * 2 ** exposure <= 0.75) {
          // Dithering rounds to either neighbouring level, so stay within one of the exact value.
          expect(Math.abs(output[index]![0]! - encode(linear(index / 255) * 2 ** exposure))).toBeLessThan(1);
        }
      }
      if (exposure >= 0) {
        expect(output[255]).toEqual([255, 255, 255, 255]);
        expect(new Set(output.slice(192, 255).map(pixel => pixel[0])).size).toBeGreaterThan(3);
      }
      if (exposure === 0) expect(output.slice(0, 257)).toEqual(colors.slice(0, 257));
      // A colour reaches the luminance a gray would. While it fits, one shared gain keeps its linear
      // proportions; past white it fades toward white instead, keeping its channels in order.
      const actual = output[256]!.slice(0, 3).map(v => linear(v / 255));
      const source = colors[256]!.slice(0, 3).map(v => linear(v / 255));
      const luminance = (rgb: number[]) => 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
      const gain = 2 ** exposure;
      const exposed = luminance(source) * gain;
      const shoulder = (gain - 1) / (0.25 * (gain - 0.75));
      const expected = exposure > 0 && exposed > 0.75 ? 0.75 + (exposed - 0.75) / (1 + shoulder * (exposed - 0.75)) : exposed;
      expect(Math.abs(luminance(actual) / expected - 1)).toBeLessThan(0.03);
      expect(actual[0]).toBeGreaterThan(actual[1]!);
      expect(actual[1]).toBeGreaterThan(actual[2]!);
      if (Math.max(...source) * expected / luminance(source) <= 1) {
        for (let channel = 1; channel < 3; channel++) {
          expect(Math.abs(actual[channel]! / actual[0]! - source[channel]! / source[0]!)).toBeLessThan(0.01);
        }
      } else expect(actual[0]).toBeCloseTo(1, 5);
      // Use equivalent PNG round trips for Firefox's native translucent RGB quantization.
      const nativePng = await new Promise<Blob>((resolve, reject) => target.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Native PNG encoding failed.')), 'image/png',
      ));
      expect(pixels(await decode(await renderer.exportPng(edited)))).toEqual(pixels(await decode(nativePng)));
    }
    // Exposure precedes brightness, using floating-point light without byte rounding between them.
    const originalColor = colors[256]!.slice(0, 3).map(v => linear(v / 255));
    const luminance = originalColor[0]! * 0.5 * 0.2126 + originalColor[1]! * 0.5 * 0.7152 + originalColor[2]! * 0.5 * 0.0722;
    renderer.render(target, updateImageAdjustments(state, { exposure: -1, brightness: 0 }));
    // Brightness 0 applies its darkening curve to the exposed lightness as one gain.
    const lightness = Math.cbrt(luminance);
    const gain = (1 - 1.46 * lightness * (1 - lightness) ** 1.3) ** 3;
    for (let channel = 0; channel < 3; channel++) {
      // Within one level: the ordered dither may round to either neighbour.
      expect(Math.abs(pixels(target)[256]![channel]! - encode(originalColor[channel]! * 0.5 * gain))).toBeLessThan(1);
    }
    // Changing only exposure must invalidate the adjusted-source cache.
    renderer.render(target, updateImageAdjustments(state, { exposure: -1 }));
    renderer.render(target, state);
    expect(pixels(target).slice(0, 257)).toEqual(colors.slice(0, 257));
    const original = canvas(colors.length, 1); original.getContext('2d')!.drawImage(bitmap, 0, 0);
    expect(pixels(original).slice(0, 257)).toEqual(colors.slice(0, 257));
  });

  it.each([false, true])('adjusts source RGB without changing alpha, annotations, or the original (HTML-only buffers: %s)', async htmlOnly => {
    const colors = [[60, 120, 180, 255], [200, 100, 40, 255], [100, 150, 200, 128], [0, 0, 0, 0], [240, 240, 240, 255], [85, 101, 171, 255]];
    const { bitmap, renderer, state } = await fixture(3, 2, colors);
    if (htmlOnly) vi.stubGlobal('OffscreenCanvas', undefined);
    const target = canvas(3, 2);
    const original = canvas(3, 2);
    original.getContext('2d')!.drawImage(bitmap, 0, 0);
    const sourcePixels = pixels(original);
    for (const [brightness, contrast, saturation, expected] of [
      [0.5, 1, 1, [47, 96, 146, 255]], [2, 1, 1, [74, 145, 216, 255]],
      [0, 1, 1, [35, 74, 114, 255]], [0.5, 1, 1, [47, 96, 146, 255]], [1, 1, 1, colors[0]!],
      [1, 0, 1, [62, 124, 186, 255]], [1, 0.5, 1, [61, 122, 183, 255]],
      [1, 2, 1, [57, 115, 173, 255]], [1, 1, 1, colors[0]!],
      [0.5, 2, 1, [40, 84, 128, 255]],
      [1, 1, 0, [116, 116, 116, 255]], [1, 1, 0.5, [91, 119, 148, 255]],
      [1, 1, 2, [14, 118, 203, 255]], [1, 1, 1, colors[0]!],
      [0.5, 2, 0, [81, 81, 81, 255]],
      [1, 2, 0.5, [88, 115, 143, 255]],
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
    expect(pixels(target)[1]).toEqual([223, 112, 46, 255]);
    renderer.render(target, updateImageAdjustments(state, { brightness: 1.5, contrast: 2 }));
    expect(pixels(target)[5]).toEqual([107, 127, 212, 255]); // Contrast receives fractional brightness results.
    renderer.render(target, updateImageAdjustments(state, { brightness: 2, contrast: 0.5, saturation: 2 }));
    expect(pixels(target)[1]).toEqual([232, 105, 9, 255]);
    const legacy = JSON.parse(JSON.stringify(updateImageAdjustments(state, { brightness: 0.5 })));
    Reflect.deleteProperty(legacy.adjustments, 'saturation');
    renderer.render(target, legacy);
    expect(pixels(target)[0]).toEqual([47, 96, 146, 255]);
    Reflect.deleteProperty(legacy.adjustments, 'contrast');
    renderer.render(target, legacy);
    expect(pixels(target)[0]).toEqual([47, 96, 146, 255]);
    Reflect.deleteProperty(legacy.adjustments, 'exposure');
    renderer.render(target, legacy);
    expect(pixels(target)[0]).toEqual([47, 96, 146, 255]);
    const annotated = addAnnotation(updateImageAdjustments(state, { brightness: 0, contrast: 0, saturation: 0, exposure: -1 }), {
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
      // Dithering can repeat a neighbouring level, so a few fewer distinct values remain.
      expect(new Set(values).size).toBeGreaterThan(180);
      for (let value = 1; value < output.length; value++) {
        const [r, g, b, a] = output[value]!;
        expect([g, b, a]).toEqual([r, r, 255]);
        expectDitheredRamp(values, value);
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

  it('keeps contrast ramps ordered and detailed while anchoring black, middle gray, and white', async () => {
    const ramp = Array.from({ length: 256 }, (_, value) => [value, value, value, 255]);
    const { renderer, state } = await fixture(256, 1, ramp);
    const target = canvas(256, 1);
    for (const contrast of [0, 0.5, 1, 1.5, 2]) {
      renderer.render(target, updateImageAdjustments(state, { contrast }));
      const output = pixels(target);
      expect(output[0]).toEqual(ramp[0]);
      expect(output[128]).toEqual(ramp[128]);
      expect(output[255]).toEqual(ramp[255]);
      expect(new Set(output.map(pixel => pixel[0])).size).toBeGreaterThan(180);
      for (let value = 1; value < output.length; value++) {
        const [r, g, b, a] = output[value]!;
        expect([g, b, a]).toEqual([r, r, 255]);
        expectDitheredRamp(output.map(pixel => pixel[0]!), value);
        if (contrast > 1 && value < 128 || contrast < 1 && value > 128) expect(r).toBeLessThanOrEqual(value);
        if (contrast < 1 && value < 128 || contrast > 1 && value > 128) expect(r).toBeGreaterThanOrEqual(value);
      }
      if (contrast === 1) expect(output).toEqual(ramp);
    }
  });

  it('preserves perceptual hue through contrast and lightness through saturation, including out-of-gamut colors', async () => {
    const colors = [[200, 100, 40, 255], [60, 120, 180, 255], [80, 170, 90, 255],
      [190, 80, 150, 255], [230, 200, 80, 255], [90, 80, 180, 255]];
    const { renderer, state } = await fixture(6, 1, colors);
    const target = canvas(6, 1);
    const chroma = (lab: number[]) => Math.hypot(lab[1]!, lab[2]!);
    for (const [contrast, saturation] of [[0, 1], [2, 1], [1, 0], [1, 0.5], [1, 2], [2, 2]] as const) {
      renderer.render(target, updateImageAdjustments(state, { contrast, saturation }));
      const output = pixels(target);
      for (let index = 0; index < colors.length; index++) {
        const original = oklab(colors[index]!);
        const actual = oklab(output[index]!);
        if (contrast === 1) expect(Math.abs(actual[0]! - original[0]!)).toBeLessThan(0.003);
        if (saturation === 0) {
          expect(output[index]![0]).toBe(output[index]![1]);
          expect(output[index]![1]).toBe(output[index]![2]);
        } else {
          // Compare hue directions without an angle wrap at red.
          const dot = (original[1]! * actual[1]! + original[2]! * actual[2]!) / (chroma(original) * chroma(actual));
          expect(dot).toBeGreaterThan(Math.cos(0.03));
          expect(chroma(actual)).toBeLessThanOrEqual(chroma(original) * saturation * actual[0]! / original[0]! + 0.003);
          if (contrast === 1 && saturation < 1) expect(Math.abs(chroma(actual) - chroma(original) * saturation)).toBeLessThan(0.003);
          if (contrast === 1 && saturation > 1) expect(chroma(actual)).toBeGreaterThanOrEqual(chroma(original) - 0.003);
        }
      }
    }
  });

  it('keeps saturation boosts progressive near the gamut boundary instead of hitting an early plateau', async () => {
    const colors = [[230, 42, 21, 255], [60, 120, 180, 255], [190, 80, 150, 255]];
    const { renderer, state } = await fixture(3, 1, colors);
    const target = canvas(3, 1);
    const previous = colors.map(oklab).map(lab => Math.hypot(lab[1]!, lab[2]!));
    const steps: number[][][] = [];
    for (const saturation of [1.1, 1.25, 1.5, 1.75, 2]) {
      renderer.render(target, updateImageAdjustments(state, { saturation }));
      const result = pixels(target);
      steps.push(result);
      for (let index = 0; index < colors.length; index++) {
        const lab = oklab(result[index]!);
        const chroma = Math.hypot(lab[1]!, lab[2]!);
        expect(chroma).toBeGreaterThan(previous[index]!);
        previous[index] = chroma;
        expect(Math.abs(lab[0]! - oklab(colors[index]!)[0]!)).toBeLessThan(0.003);
      }
    }
    for (let index = 0; index < colors.length; index++) {
      expect(new Set(steps.map(step => JSON.stringify(step[index]))).size).toBe(steps.length);
    }
  });

  it('preserves lightness and hue across the sRGB cube when boosting saturated and near-boundary colors', async () => {
    const levels = [0, 1, 16, 64, 128, 192, 254, 255];
    const colors = levels.flatMap(r => levels.flatMap(g => levels.map(b => [r, g, b, 255])));
    const { renderer, state } = await fixture(colors.length, 1, colors);
    const target = canvas(colors.length, 1);
    for (const saturation of [1.25, 2]) {
      renderer.render(target, updateImageAdjustments(state, { saturation }));
      const output = pixels(target);
      for (let index = 0; index < colors.length; index++) {
        const before = oklab(colors[index]!);
        const after = oklab(output[index]!);
        const chroma = Math.hypot(before[1]!, before[2]!);
        const actualChroma = Math.hypot(after[1]!, after[2]!);
        // Tolerances include the single final 8-bit quantization and its dither; near black one
        // level moves Oklab lightness by up to 0.01.
        expect(Math.abs(after[0]! - before[0]!)).toBeLessThan(before[0]! < 0.15 ? 0.01 : 0.006);
        expect(actualChroma).toBeGreaterThanOrEqual(chroma - 0.006);
        expect(actualChroma).toBeLessThanOrEqual(chroma * saturation + 0.006);
        if (chroma > 0.05) {
          const dot = (before[1]! * after[1]! + before[2]! * after[2]!) / (chroma * actualChroma);
          expect(dot).toBeGreaterThan(Math.cos(0.05));
        }
      }
    }
  });

  it('changes contrast without changing linear RGB proportions, including saturated highlights', async () => {
    const colors = [[240, 44, 22, 255], [10, 100, 200, 255], [230, 220, 40, 255], [40, 120, 60, 255]];
    const { renderer, state } = await fixture(4, 1, colors);
    const target = canvas(4, 1);
    const proportions = (pixel: number[]) => {
      const values = pixel.slice(0, 3).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const sum = values.reduce((a, b) => a + b);
      return values.map(value => value / sum);
    };
    for (const contrast of [0, 0.5, 1.5, 2]) {
      renderer.render(target, updateImageAdjustments(state, { contrast }));
      const output = pixels(target);
      for (let index = 0; index < colors.length; index++) {
        const original = proportions(colors[index]!);
        for (const [channel, value] of proportions(output[index]!).entries()) {
          expect(Math.abs(value - original[channel]!)).toBeLessThan(0.004);
        }
      }
    }
  });

  it('fades saturation boosts out in deep shadows while reductions apply in full', async () => {
    // The same muted purple in deep shadow and in the midtones: both have ample headroom, so only
    // the shadow fade separates their boosts. Saturation 2 doubles the midtone's chroma.
    const colors = [[22, 16, 36, 255], [100, 90, 130, 255]];
    const { renderer, state } = await fixture(2, 1, colors);
    const target = canvas(2, 1);
    const chroma = (pixel: number[]) => { const lab = oklab(pixel); return Math.hypot(lab[1]!, lab[2]!); };
    renderer.render(target, updateImageAdjustments(state, { saturation: 2 }));
    const boosted = pixels(target);
    expect(chroma(boosted[0]!) / chroma(colors[0]!)).toBeLessThan(1.8);
    expect(chroma(boosted[1]!) / chroma(colors[1]!)).toBeGreaterThan(1.9);
    renderer.render(target, updateImageAdjustments(state, { saturation: 0 }));
    for (const [r, g, b] of pixels(target)) expect([g, b]).toEqual([r, r]);
  });

  it('uses perceptual grayscale and preserves neutral gray and saturated primaries at higher saturation', async () => {
    const gray = [128, 128, 128, 255];
    const colors = [red, green, blue, gray, [1, 2, 3, 255], [4, 2, 1, 255], [0, 1, 0, 255], [254, 255, 254, 255]];
    const { renderer, state } = await fixture(8, 1, colors);
    const target = canvas(8, 1);
    renderer.render(target, updateImageAdjustments(state, { saturation: 0 }));
    const output = pixels(target);
    expect(output.slice(0, 4)).toEqual([[136, 136, 136, 255], [211, 211, 211, 255], [85, 85, 85, 255], gray]);
    for (let index = 4; index < colors.length; index++) {
      const value = oklab(colors[index]!)[0]! ** 3;
      const encoded = 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
      const [r, g, b, a] = output[index]!;
      // Dithering rounds to either neighbouring level.
      expect(Math.abs(r! - encoded)).toBeLessThan(1);
      expect([g, b, a]).toEqual([r, r, 255]);
    }
    renderer.render(target, updateImageAdjustments(state, { saturation: 2 }));
    expect(pixels(target).slice(0, 4)).toEqual([red, green, blue, gray]);
  });

  it('reduces deep blue smoothly through the small sRGB gamut concavity', async () => {
    const { renderer, state } = await fixture(1, 1, [blue]);
    const target = canvas(1, 1);
    let previous = Math.hypot(oklab(blue)[1]!, oklab(blue)[2]!);
    for (const [saturation, expected] of [
      [0.99, [0, 7, 253, 255]], [0.9, [0, 39, 237, 255]],
      [0.5, [38, 77, 171, 255]], [0, [85, 85, 85, 255]],
    ] as const) {
      renderer.render(target, updateImageAdjustments(state, { saturation }));
      const result = pixels(target)[0]!;
      // A neutral linear-RGB blend fits the concavity without clipping a
      // negative red channel or jumping to the other side of the Oklab boundary.
      expect(result).toEqual(expected);
      const lab = oklab(result);
      expect(Math.abs(lab[0]! - oklab(blue)[0]!)).toBeLessThan(0.003);
      const chroma = Math.hypot(lab[1]!, lab[2]!);
      expect(chroma).toBeLessThan(previous);
      previous = chroma;
    }
  });

  it('blends every filter look by strength from exact original pixels to the full look, keeping alpha', async () => {
    const colors = [red, green, blue, [128, 128, 128, 255], [200, 140, 90, 255], [40, 60, 30, 255], [230, 220, 250, 128], [10, 5, 20, 64]];
    const { renderer, state } = await fixture(8, 1, colors);
    const target = canvas(8, 1);
    renderer.render(target, state);
    const original = pixels(target);
    for (const name of imageFilterNames) {
      renderer.render(target, updateImageFilter(state, { name, strength: 1 }));
      const full = pixels(target);
      expect(full.some((pixel, index) => pixel.some((value, channel) => value !== original[index]![channel])), name).toBe(true);
      renderer.render(target, updateImageFilter(state, { name, strength: 0.5 }));
      const half = pixels(target);
      for (let index = 0; index < colors.length; index++) {
        expect(half[index]![3], name).toBe(original[index]![3]);
        expect(full[index]![3], name).toBe(original[index]![3]);
        for (let channel = 0; channel < 3; channel++) {
          const [low, high] = [original[index]![channel]!, full[index]![channel]!].sort((x, y) => x - y);
          // Dithering may round half a step past either end.
          expect(half[index]![channel], `${name} ${index}`).toBeGreaterThanOrEqual(low! - 1);
          expect(half[index]![channel], `${name} ${index}`).toBeLessThanOrEqual(high! + 1);
        }
      }
      renderer.render(target, updateImageFilter(state, { name, strength: 0 }));
      expect(pixels(target), name).toEqual(original);
    }
  });

  it('keeps every filter look ordered along a gray ramp, with black and white in reach', async () => {
    const ramp = Array.from({ length: 256 }, (_, value) => [value, value, value, 255]);
    const { renderer, state } = await fixture(256, 1, ramp);
    const target = canvas(256, 1);
    for (const name of imageFilterNames) {
      renderer.render(target, updateImageFilter(state, { name, strength: 1 }));
      const output = pixels(target);
      const lightness = output.map(pixel => 255 * oklab(pixel)[0]!);
      for (let index = 1; index < 256; index++) {
        if (index >= 8) expect(lightness[index], `${name} ${index}`).toBeGreaterThanOrEqual(lightness[index - 8]! - 0.01);
        expect(lightness[index], `${name} ${index}`).toBeGreaterThanOrEqual(lightness[index - 1]! - 1.5);
      }
      // Faded looks lift black on purpose, but no look crushes or blows out the ends.
      expect(Math.max(...output[0]!.slice(0, 3)), name).toBeLessThanOrEqual(name === 'fade' || name === 'film' ? 40 : 4);
      expect(Math.min(...output[255]!.slice(0, 3)), name).toBeGreaterThanOrEqual(232);
      if (name === 'mono' || name === 'noir') for (const [r, g, b] of output) expect([g, b], name).toEqual([r, r]);
    }
  });

  it('applies the filter before Finetune, so later adjustments act on the filtered colours', async () => {
    const colors = [[200, 140, 90, 255], [70, 110, 160, 255], [128, 128, 128, 255]];
    const { renderer, state } = await fixture(3, 1, colors);
    const target = canvas(3, 1);
    // Warm tints grays; removing saturation afterwards leaves only grays.
    renderer.render(target, updateImageFilter(state, { name: 'warm', strength: 1 }));
    const [, , tinted] = pixels(target);
    expect(tinted![0]).toBeGreaterThan(tinted![2]!);
    renderer.render(target, updateImageAdjustments(updateImageFilter(state, { name: 'warm', strength: 1 }), { saturation: 0 }));
    for (const [r, g, b] of pixels(target)) expect([g, b]).toEqual([r, r]);
    // Mono drops colour first, so a saturation boost has nothing to restore.
    renderer.render(target, updateImageAdjustments(updateImageFilter(state, { name: 'mono', strength: 1 }), { saturation: 2 }));
    for (const [r, g, b] of pixels(target)) expect([g, b]).toEqual([r, r]);
    const filtered = updateImageAdjustments(updateImageFilter(state, { name: 'film', strength: 0.75 }), { brightness: 1.3 });
    const preview = canvas(3, 1);
    renderer.render(preview, filtered);
    expect(pixels(await decode(await renderer.exportPng(filtered)))).toEqual(pixels(preview));
  });

  it('sets the image on a background with padding, rounded corners, and a shadow, the same in preview and PNG', async () => {
    const { bitmap, renderer, state } = await fixture(100, 80, Array.from({ length: 8000 }, () => red));
    const plain = updateImageBackground(state, { name: 'paper', padding: 0.25, cornerRadius: 0, shadow: 0 });
    const at = (target: HTMLCanvasElement, x: number, y: number) => pixels(target)[y * target.width + x]!;
    const target = canvas(140, 120);
    renderer.render(target, plain);
    // 20px of opaque background on every side, then the image's exact pixels.
    expect(at(target, 20, 20)).toEqual(red);
    expect(at(target, 119, 99)).toEqual(red);
    for (const [x, y] of [[0, 0], [139, 119], [19, 60], [120, 60]] as const) {
      const [r, g, b, a] = at(target, x, y);
      expect(Math.min(r!, g!, b!)).toBeGreaterThan(200);
      expect(a).toBe(255);
    }
    const below = at(target, 70, 104)[0]!;
    const styled = updateImageBackground(state, { name: 'paper', padding: 0.25, cornerRadius: 0.25, shadow: 1 });
    renderer.render(target, styled);
    expect(at(target, 20, 20)[1]).toBeGreaterThan(80);
    expect(at(target, 70, 20)).toEqual(red);
    expect(at(target, 70, 104)[0]).toBeLessThan(below - 20);
    // Chromium moves a canvas from the GPU to the CPU once it has been read back repeatedly, and
    // the two round gradients and shadows up to 2 levels apart. Read each compared canvas only
    // once, so both sides are drawn by the same rasterizer and must match exactly.
    const preview = canvas(140, 120);
    renderer.render(preview, styled);
    expect(pixels(await decode(await renderer.exportPng(styled)))).toEqual(pixels(preview));
    // The viewport moves the whole composition, and nothing paints outside the output.
    const wide = canvas(160, 140);
    renderer.render(wide, styled, { outputToCanvas: translationMatrix(10, 10) });
    expect(at(wide, 5, 70)).toEqual([0, 0, 0, 0]);
    expect(at(wide, 80, 135)).toEqual([0, 0, 0, 0]);
    expect(at(wide, 80, 70)).toEqual(red);
    // Adjustment gestures draw through the display-resolution path; it composes alike.
    const interactive = createInteractiveRenderer('original', bitmap);
    cleanup.push(() => interactive.dispose());
    const adjusted = updateImageAdjustments(styled, { brightness: 0.5 });
    const settled = canvas(140, 120);
    renderer.render(settled, adjusted);
    const live = canvas(140, 120);
    interactive.render(live, adjusted);
    expect(pixels(live)).toEqual(pixels(settled));
  });

  it('uses the same adjusted source before crop, flips, rotation, resizing, and viewport mapping', async () => {
    const { renderer, state } = await fixture();
    const edited = updateImageAdjustments(updateImageGeometry(state, {
      crop: { x: 1, y: 0, width: 2, height: 2 }, flipX: true, rotation: Math.PI / 2,
      outputSize: { width: 4, height: 4 },
    }), { brightness: 0.5 });
    const expected = [[0, 247, 247, 255], [0, 0, 205, 255], [215, 0, 215, 255], [0, 243, 0, 255]];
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

  it.each([255, 128])('keeps fractional crop area and source alpha through viewport mapping and PNG (alpha: %s)', async alpha => {
    const { renderer, state } = await fixture(3, 2, Array.from({ length: 6 }, () => [255, 0, 0, alpha]));
    for (const { geometry, shift } of [
      { geometry: { crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 } }, shift: translationMatrix(0.25, 0) },
      { geometry: { crop: { x: 0.5, y: 0.25, width: 1, height: 0.5 } }, shift: translationMatrix(0, 0.25) },
      { geometry: { crop: { x: 0.75, y: 0.5, width: 0.5, height: 0.5 } }, shift: translationMatrix(0.25, 0.25) },
      { geometry: { crop: { x: 1.25, y: 0.25, width: 0.75, height: 1 } }, shift: translationMatrix(0.25, 0) },
      { geometry: { crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 }, rotation: Math.PI / 2, flipX: true }, shift: translationMatrix(0, 0.25) },
    ]) {
      const edited = updateImageGeometry(state, geometry);
      // Each natural output fits in one pixel. Quarter turns/mirrors preserve area.
      const expectedAlpha = Math.round(alpha * geometry.crop.width * geometry.crop.height);
      let reference: number[] | null = null;
      for (const viewport of [identityMatrix(), shift]) {
        for (const target of [canvas(1, 1), new OffscreenCanvas(1, 1)]) {
          renderer.render(target, edited, { outputToCanvas: viewport });
          const pixel = pixels(target)[0]!;
          const label = JSON.stringify({ geometry, viewport, offscreen: 'convertToBlob' in target, pixel });
          expect(pixel.slice(0, 3), label).toEqual([255, 0, 0]);
          expect(Math.abs(pixel[3]! - expectedAlpha), label).toBeLessThanOrEqual(1);
          reference ??= pixel;
          expect(pixel).toEqual(reference);
        }
      }
      expect(pixels(await decode(await renderer.exportPng(edited)))[0]).toEqual(reference);
    }
  });

  it('keeps a rotated translucent fractional crop seamless inside its image footprint', async () => {
    const color = [255, 0, 0, 128];
    const { renderer, state } = await fixture(4, 4, Array.from({ length: 16 }, () => color));
    const edited = updateImageGeometry(state, {
      crop: { x: 0.25, y: 0.5, width: 2.5, height: 2.5 },
      rotation: Math.PI / 4, outputSize: { width: 32, height: 32 },
    });
    const exported = pixels(await decode(await renderer.exportPng(edited)));
    for (const target of [canvas(32, 32), new OffscreenCanvas(32, 32)]) {
      renderer.render(target, edited);
      const frame = pixels(target);
      // The square maps to a diamond centered at (16, 16). Stay away from its
      // antialiased boundary: interior opacity is the original's, with no seam.
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const distance = Math.abs(x + 0.5 - 16) + Math.abs(y + 0.5 - 16);
        if (distance <= 13) expect(frame[y * 32 + x]).toEqual(color);
        if (distance >= 19) expect(frame[y * 32 + x]).toEqual([0, 0, 0, 0]);
      }
      expect(frame).toEqual(exported);
    }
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
