import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImageDocument, identityMatrix, multiplyMatrices, planImageTransform, transformPoint, updateImageAdjustments, updateImageFilter, updateImageGeometry } from '@onwrite/quadro-core';
import { createCanvasRenderer, createInteractiveRenderer } from '../src/renderer.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function canvas(width: number, height: number): HTMLCanvasElement {
  const result = document.createElement('canvas'); result.width = width; result.height = height; return result;
}

function data(target: HTMLCanvasElement): Uint8ClampedArray {
  return target.getContext('2d')!.getImageData(0, 0, target.width, target.height).data;
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const result = canvas(bitmap.width, bitmap.height); result.getContext('2d')!.drawImage(bitmap, 0, 0); return result;
  } finally { bitmap.close(); }
}

describe('interactive adjustment rendering', () => {
  it.each(['unavailable', 'lost'] as const)('uses the CPU reference when GPU access is %s', async mode => {
    const source = canvas(512, 512);
    const context = source.getContext('2d')!;
    context.fillStyle = 'rgb(60, 140, 200)'; context.fillRect(0, 0, 512, 512);
    context.fillStyle = 'rgba(200, 70, 30, 0.5)'; context.clearRect(0, 0, 256, 512); context.fillRect(0, 0, 256, 512);
    const image = await createImageBitmap(source);
    const direct = createCanvasRenderer('fallback', image);
    const interactive = createInteractiveRenderer('fallback', image);
    cleanup.push(() => image.close(), () => direct.dispose(), () => interactive.dispose());
    let gl: WebGL2RenderingContext | null = null;
    const getContext = OffscreenCanvas.prototype.getContext;
    vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockImplementation(function (this: OffscreenCanvas, ...args: Parameters<typeof getContext>) {
      if (args[0] === 'webgl2' && mode === 'unavailable') return null;
      const context = Reflect.apply(getContext, this, args) as ReturnType<typeof getContext>;
      if (args[0] === 'webgl2') gl = context as WebGL2RenderingContext | null;
      return context;
    });
    const document = updateImageAdjustments(createImageDocument({ id: 'fallback', width: 512, height: 512 }), { saturation: 1.6 });
    const actual = canvas(512, 512); const expected = canvas(512, 512);
    interactive.render(actual, document);
    if (mode === 'lost' && gl) {
      const context: WebGL2RenderingContext = gl;
      // The factory may already have declined and released a software context.
      if (!context.isContextLost()) context.getExtension('WEBGL_lose_context')!.loseContext();
      await expect.poll(() => context.isContextLost()).toBe(true);
    }
    // Recompute from the original on the same call that detects context loss.
    const edited = updateImageAdjustments(document, { brightness: 0.6, contrast: 1.4, exposure: 0.5 });
    interactive.render(actual, edited);
    direct.render(expected, edited);
    const before = data(expected); const after = data(actual);
    let differences = 0;
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) differences++;
    expect(differences).toBe(0);
  });

  it.each(['brightness', 'contrast', 'saturation', 'exposure'] as const)('retains fine detail during %s changes at native resolution and zoom', async key => {
    const source = canvas(1024, 512);
    const context = source.getContext('2d')!;
    for (let x = 0; x < source.width; x++) {
      context.fillStyle = x % 2 ? 'rgb(230, 170, 90)' : 'rgb(30, 60, 130)';
      context.fillRect(x, 0, 1, source.height);
    }
    const image = await createImageBitmap(source);
    const direct = createCanvasRenderer('detail', image);
    const interactive = createInteractiveRenderer('detail', image);
    cleanup.push(() => image.close(), () => direct.dispose(), () => interactive.dispose());
    const document = updateImageAdjustments(createImageDocument({ id: 'detail', width: 1024, height: 512 }), { [key]: 0.5 });
    const actual = canvas(1024, 512); const expected = canvas(1024, 512);
    const zoom = { a: 2, b: 0, c: 0, d: 2, e: -100, f: -80 };
    for (const { width, viewport } of [
      { width: 1024, viewport: identityMatrix() }, { width: 1024, viewport: zoom },
      { width: 1280, viewport: zoom },
    ]) {
      actual.width = expected.width = width;
      const options = { outputToCanvas: viewport, imageSmoothingEnabled: false };
      for (const edited of [document, updateImageGeometry(document, { flipX: true })]) {
        direct.render(expected, edited, options);
        interactive.render(actual, edited, options);
        const before = data(expected); const during = data(actual);
        // Lost detail would differ by the stripes' ~200 levels. The optional GPU pass may round one
        // level away from the CPU reference (Linux WebKit's software WebGL does past column 1024);
        // the CPU path's exact match is covered above.
        let largest = 0;
        for (let i = 0; i < before.length; i++) largest = Math.max(largest, Math.abs(before[i]! - during[i]!));
        expect(largest).toBeLessThanOrEqual(1);
      }
    }
  });

  it.each([false, true])('keeps source geometry, annotation coordinates, alpha, and exact PNG export while reducing preview work (HTML fallback: %s)', async htmlOnly => {
    const source = canvas(1024, 512);
    const context = source.getContext('2d')!;
    context.fillStyle = 'rgb(180, 90, 40)'; context.fillRect(0, 0, 512, 512);
    context.fillStyle = 'rgb(40, 100, 180)'; context.fillRect(512, 0, 512, 512);
    context.clearRect(600, 0, 424, 120);
    // Minification before nonlinear adjustments can differ from source-quality export.
    for (let x = 0; x < 1024; x++) {
      context.fillStyle = x % 2 ? 'white' : 'black'; context.fillRect(x, 480, 1, 32);
    }
    const image = await createImageBitmap(source);
    cleanup.push(() => image.close());
    if (htmlOnly) vi.stubGlobal('OffscreenCanvas', undefined);
    const direct = createCanvasRenderer('proxy', image);
    const interactive = createInteractiveRenderer('proxy', image);
    cleanup.push(() => direct.dispose(), () => interactive.dispose());
    const document = updateImageAdjustments(createImageDocument({ id: 'proxy', width: 1024, height: 512 }, {
      crop: { x: 0.5, y: 0.5, width: 1023, height: 511 }, rotation: Math.PI / 2, flipX: true,
      outputSize: { width: 96, height: 160 },
    }, [{
      type: 'rectangle', id: 'paint', rect: { x: 12, y: 90, width: 15, height: 15 },
      transform: identityMatrix(), opacity: 1, fill: { r: 25, g: 220, b: 75, a: 1 }, stroke: null,
    }]), { brightness: 0.3, contrast: 1.5, saturation: 1.4 });
    const actual = canvas(192, 320); const expected = canvas(192, 320);
    const viewport = { a: 1.8, b: 0, c: 0, d: 1.8, e: 10, f: 12 };
    direct.render(expected, document, { outputToCanvas: viewport });
    expect(interactive.render(actual, document, { outputToCanvas: viewport })).toEqual(planImageTransform(document));
    const mapping = multiplyMatrices(viewport, planImageTransform(document).sourceToOutput);
    const at = (target: HTMLCanvasElement, x: number, y: number) => {
      const point = transformPoint({ x, y }, mapping);
      return Array.from(target.getContext('2d')!.getImageData(Math.floor(point.x), Math.floor(point.y), 1, 1).data);
    };
    // The export dithers source pixels before resampling them, the preview after; in flat areas
    // the two can land on neighbouring levels.
    const near = (a: number[], b: number[]) => a.every((value, channel) => Math.abs(value - b[channel]!) <= 1);
    for (const [x, y] of [[200, 200], [800, 250], [800, 50]]) expect(near(at(actual, x!, y!), at(expected, x!, y!))).toBe(true);
    // Annotations stay in output coordinates, outside the adjusted image cache.
    const paint = transformPoint({ x: 20, y: 98 }, viewport);
    expect(Array.from(actual.getContext('2d')!.getImageData(Math.floor(paint.x), Math.floor(paint.y), 1, 1).data)).toEqual([25, 220, 75, 255]);
    expect(data(actual)).not.toEqual(data(expected)); // Intermediate sampling is allowed to be approximate.
    expect(data(await decode(await interactive.exportPng(document)))).toEqual(data(await decode(await direct.exportPng(document))));
    // Each new value starts from the unadjusted proxy, without accumulated edits.
    interactive.render(actual, updateImageAdjustments(document, { brightness: 1.8 }), { outputToCanvas: viewport });
    interactive.render(actual, document, { outputToCanvas: viewport });
    expect(near(at(actual, 200, 200), at(expected, 200, 200))).toBe(true);
    const exposed = updateImageAdjustments(document, { exposure: -1 });
    direct.render(expected, exposed, { outputToCanvas: viewport });
    interactive.render(actual, exposed, { outputToCanvas: viewport });
    expect(near(at(actual, 200, 200), at(expected, 200, 200))).toBe(true);
    expect(data(await decode(await interactive.exportPng(exposed)))).toEqual(data(await decode(await direct.exportPng(exposed))));
    interactive.dispose();
    expect(() => interactive.render(actual, document)).toThrow('disposed');
  });
  it('keeps each target\'s pixels when one raster is redrawn with other edits before the first is read', async () => {
    const source = canvas(8, 4);
    source.getContext('2d')!.fillStyle = 'rgb(80, 120, 160)';
    source.getContext('2d')!.fillRect(0, 0, 8, 4);
    const image = await createImageBitmap(source);
    const direct = createCanvasRenderer('shared', image);
    const interactive = createInteractiveRenderer('shared', image);
    cleanup.push(() => image.close(), () => direct.dispose(), () => interactive.dispose());
    const original = createImageDocument({ id: 'shared', width: 8, height: 4 });
    const documents = [original, updateImageFilter(original, { name: 'warm', strength: 1 }),
      updateImageAdjustments(original, { brightness: 0.4 }), updateImageFilter(original, { name: 'mono', strength: 1 })];
    // Filter thumbnails draw like this: same size and placement, a different look each time.
    const targets = documents.map(document => { const target = canvas(8, 4); interactive.render(target, document); return target; });
    for (const [index, document] of documents.entries()) {
      const expected = canvas(8, 4);
      direct.render(expected, document);
      expect(Array.from(data(targets[index]!)), `document ${index}`).toEqual(Array.from(data(expected)));
    }
  });
});
