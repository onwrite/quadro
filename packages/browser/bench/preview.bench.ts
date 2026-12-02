import { inject, it } from 'vitest';
import { commands } from 'vitest/browser';
import { createImageDocument, updateImageAdjustments } from '@onwrite/quadro-core';
import { createEditorController } from '../src/controller.js';
import { createCanvasRenderer, createInteractiveRenderer } from '../src/renderer.js';
import { applyAdjustments } from '../src/adjustments.js';
import { createGpuAdjustments } from '../src/gpu-adjustments.js';

declare module 'vitest/browser' {
  interface BrowserCommands { recordPreviewBenchmark(report: unknown): Promise<void> }
}
declare module 'vitest' {
  interface ProvidedContext { forceCPU: boolean }
}

function summary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return { samples: sorted.length, median, p95: sorted[Math.ceil(sorted.length * 0.95) - 1]! };
}

function canvas(width: number, height: number): HTMLCanvasElement {
  const result = document.createElement('canvas'); result.width = width; result.height = height; return result;
}

it('records full-resolution kernel, rendering, and controller latency on a local photo', async () => {
  const probe = new OffscreenCanvas(1, 1).getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const colorProbe = createGpuAdjustments(new ImageData(1, 1));
  const gpuColorPassAvailable = colorProbe !== null;
  colorProbe?.dispose();
  if (inject('forceCPU') && gpuColorPassAvailable) {
    throw new Error('The CPU reference must disable the optional color pass.');
  }
  const debug = probe?.getExtension('WEBGL_debug_renderer_info');
  const gpu = probe ? debug ? probe.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'available (renderer info hidden)' : 'unavailable';
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const response = await fetch(new URL('../../../examples/vanilla/src/assets/coastal-study.jpg', import.meta.url));
  if (!response.ok) throw new Error('Local benchmark photo is unavailable.');
  const photo = await createImageBitmap(await response.blob());
  const rows: unknown[] = [];
  try {
    for (const large of [false, true]) {
      const source = large ? await createImageBitmap(photo, { resizeWidth: 4096, resizeHeight: 2390, resizeQuality: 'high' }) : photo;
      try {
        const document = createImageDocument({ id: 'benchmark', width: source.width, height: source.height });
        for (const density of [1, 2]) {
          const target = canvas(900 * density, 600 * density);
          const scale = Math.min(target.width / source.width, target.height / source.height);
          const options = { outputToCanvas: { a: scale, b: 0, c: 0, d: scale,
            e: (target.width - source.width * scale) / 2, f: (target.height - source.height * scale) / 2 } };
          const direct = createCanvasRenderer('benchmark', source);
          direct.render(target, document, options);
          const original = target.getContext('2d')!.getImageData(0, 0, target.width, target.height);
          direct.dispose();
          const working = new Uint8ClampedArray(original.data.length);
          for (const key of ['brightness', 'contrast', 'saturation', 'exposure'] as const) {
            const values = Array.from({ length: 10 }, (_, i) => key === 'exposure' ? (i + 1) / 10 : 1.05 + i / 20);
            const kernel: number[] = []; const render: number[] = []; const latency: number[] = [];
            const renderer = createInteractiveRenderer('benchmark', source);
            try {
              renderer.render(target, updateImageAdjustments(document, { [key]: key === 'exposure' ? 0.05 : 1.025 }), options);
              for (const value of values) {
                const adjusted = updateImageAdjustments(document, { [key]: value });
                working.set(original.data);
                const startKernel = performance.now();
                applyAdjustments(working, adjusted.adjustments.brightness, adjusted.adjustments.contrast,
                  adjusted.adjustments.saturation, adjusted.adjustments.exposure, original.width);
                kernel.push(performance.now() - startKernel);
                const startRender = performance.now();
                renderer.render(target, adjusted, options);
                render.push(performance.now() - startRender);
              }
            } finally { renderer.dispose(); }

            const editor = createEditorController(document, source, { onError(error) { throw error; } });
            const context = target.getContext('2d')!;
            const draw = context.drawImage;
            let completed: (() => void) | null = null;
            context.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
              Reflect.apply(draw, this, args);
              if (args[0] instanceof ImageBitmap) completed?.();
            } as typeof draw;
            const edit = async (value: number) => {
              let timer: ReturnType<typeof setTimeout>;
              const frame = new Promise<number>((resolve, reject) => {
                timer = setTimeout(() => reject(new Error('Preview frame timed out.')), 30_000);
                completed = () => { clearTimeout(timer); completed = null; resolve(performance.now()); };
              });
              const start = performance.now();
              editor.updateAdjustments({ [key]: value });
              return await frame - start;
            };
            try {
              editor.setPreview(target, options); editor.beginTransaction();
              const firstInput = await edit(values[0]!);
              for (const value of values.slice(1)) latency.push(await edit(value));
              rows.push({ source: large ? 'photo-upscaled-10MP' : 'photo-original', sourceWidth: source.width,
                sourceHeight: source.height, density, width: target.width, height: target.height, adjustment: key,
                kernelMs: summary(kernel), renderMs: summary(render), inputToCanvasMs: summary(latency), firstInputMs: firstInput });
            } finally { completed = null; editor.dispose(); context.drawImage = draw; }
          }
        }
      } finally { if (large) source.close(); }
    }
    await commands.recordPreviewBenchmark({ date: new Date().toISOString(), userAgent: navigator.userAgent, gpu,
      forcedCPU: inject('forceCPU'), gpuColorPassAvailable, cssViewport: { width: 900, height: 600 }, rows });
  } finally { photo.close(); }
});
