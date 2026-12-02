import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestContext } from 'vitest';
import { imageFilterNames } from '@onwrite/quadro-core';
import type { ImageAdjustments, ImageFilter } from '@onwrite/quadro-core';
import { applyAdjustments } from '../src/adjustments.js';
import { createGpuAdjustments } from '../src/gpu-adjustments.js';

afterEach(() => vi.unstubAllGlobals());

function fixture(width = 256, height = 256): ImageData {
  const pixels = new ImageData(width, height);
  let random = 1729;
  for (let offset = 0; offset < pixels.data.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      pixels.data[offset + channel] = random >>> 24;
    }
    pixels.data[offset + 3] = 255;
  }
  return pixels;
}

function nativeGpuAvailable(test: TestContext): boolean {
  const probe = new OffscreenCanvas(1, 1).getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!probe) { test.skip('Native WebGL2 is unavailable.'); return false; }
  const debug = probe.getExtension('WEBGL_debug_renderer_info');
  const software = debug && /SwiftShader/i.test(probe.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  if (software) {
    expect(createGpuAdjustments(new ImageData(1, 1))).toBeNull();
    test.skip('SwiftShader is deliberately excluded from preview acceleration.');
    return false;
  }
  return true;
}

describe.each([false, true])('optional GPU color pass (HTML fallback: %s)', htmlOnly => {
  function createPass(pixels: ImageData) {
    if (htmlOnly) vi.stubGlobal('OffscreenCanvas', undefined);
    return createGpuAdjustments(pixels);
  }

  it('matches the CPU curves within one RGB byte across colors, extremes, and combined adjustments', context => {
    if (!nativeGpuAvailable(context)) return;
    const pixels = fixture();
    // Include a complete gray ramp and RGB/CMY gamut boundaries.
    for (let value = 0; value < 256; value++) pixels.data.set([value, value, value, 255], value * 4);
    for (let bits = 0; bits < 8; bits++) pixels.data.set([bits & 1 ? 255 : 0, bits & 2 ? 255 : 0, bits & 4 ? 255 : 0, 255], (256 + bits) * 4);
    const gpu = createPass(pixels);
    expect(gpu).not.toBeNull();
    if (!gpu) return;
    const output = document.createElement('canvas'); output.width = pixels.width; output.height = pixels.height;
    try {
      const cases: [Partial<ImageAdjustments>, ImageFilter | null][] = [
        ...[
          {}, { brightness: 0 }, { brightness: 2 }, { contrast: 0 }, { contrast: 2 },
          { saturation: 0 }, { saturation: 0.5 }, { saturation: 2 }, { exposure: -2 }, { exposure: 2 },
          { brightness: 1.4, contrast: 0.5, saturation: 1.8, exposure: 0.75 },
          { brightness: 0.2, contrast: 1.8, saturation: 0.3, exposure: -1 },
        ].map(values => [values, null] as [Partial<ImageAdjustments>, null]),
        ...imageFilterNames.map(name => [{}, { name, strength: 1 }] as [Partial<ImageAdjustments>, ImageFilter]),
        [{}, { name: 'film', strength: 0.35 }],
        [{ brightness: 1.3, saturation: 1.6, exposure: 0.5 }, { name: 'vivid', strength: 0.8 }],
        [{ contrast: 0.4, saturation: 0 }, { name: 'warm', strength: 1 }],
      ];
      for (const [values, filter] of cases) {
        const settings = { brightness: 1, contrast: 1, saturation: 1, exposure: 0, ...values };
        const expected = new Uint8ClampedArray(pixels.data);
        applyAdjustments(expected, settings, filter, pixels.width);
        expect(gpu.render(settings, filter)).toBe(true);
        output.getContext('2d')!.drawImage(gpu.canvas, 0, 0);
        const actual = output.getContext('2d')!.getImageData(0, 0, output.width, output.height).data;
        let maximum = 0;
        for (let i = 0; i < actual.length; i++) maximum = Math.max(maximum, Math.abs(actual[i]! - expected[i]!));
        expect(maximum, JSON.stringify({ settings, filter })).toBeLessThanOrEqual(1);
      }
    } finally { gpu.dispose(); }
    expect(gpu.render({ brightness: 1, contrast: 1, saturation: 1, exposure: 0 })).toBe(false);
  });

  it('keeps alpha and pixel orientation, and reports a lost context for CPU fallback', async context => {
    if (!nativeGpuAvailable(context)) return;
    const pixels = fixture(16, 16);
    for (let alpha = 0; alpha < 256; alpha++) pixels.data[alpha * 4 + 3] = alpha;
    const gpu = createPass(pixels);
    expect(gpu).not.toBeNull(); if (!gpu) return;
    const output = document.createElement('canvas'); output.width = output.height = 16;
    const cpu = document.createElement('canvas'); cpu.width = cpu.height = 16;
    const settings = { brightness: 1.5, contrast: 0.5, saturation: 0.5, exposure: -0.5 };
    try {
      const expected = new ImageData(new Uint8ClampedArray(pixels.data), 16, 16);
      applyAdjustments(expected.data, settings, null, expected.width);
      cpu.getContext('2d')!.putImageData(expected, 0, 0);
      expect(gpu.render(settings)).toBe(true);
      output.getContext('2d')!.drawImage(gpu.canvas, 0, 0);
      const actual = output.getContext('2d')!.getImageData(0, 0, 16, 16).data;
      const reference = cpu.getContext('2d')!.getImageData(0, 0, 16, 16).data;
      for (let offset = 0; offset < actual.length; offset += 4) {
        const alpha = actual[offset + 3]!;
        expect(alpha).toBe(reference[offset + 3]);
        // Compare stored/composited RGB: unpremultiplication magnifies one-byte
        // Canvas rounding differences when alpha is near zero.
        for (let channel = 0; channel < 3; channel++) {
          const stored = (data: Uint8ClampedArray) => Math.round(data[offset + channel]! * alpha / 255);
          expect(Math.abs(stored(actual) - stored(reference))).toBeLessThanOrEqual(1);
        }
      }
      const gl = gpu.canvas.getContext('webgl2') as WebGL2RenderingContext;
      gl.getExtension('WEBGL_lose_context')!.loseContext();
      await expect.poll(() => gpu.render(settings)).toBe(false);
    } finally { gpu.dispose(); }
  });
});
