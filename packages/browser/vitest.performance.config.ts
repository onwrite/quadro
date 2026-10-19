import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const forceCPU = process.env.PREVIEW_BENCH_CPU === '1';
// Keep the reference run's Canvas 2D graphics backend unchanged. Chromium's
// WebGL-disable flags do not consistently disable OffscreenCanvas contexts.
const cpuReference = () => ({
  name: 'preview-benchmark-cpu',
  enforce: 'pre' as const,
  transform(_source: string, id: string) {
    if (/\/gpu-adjustments\.(ts|js)(\?|$)/.test(id)) {
      return 'export function createGpuAdjustments() { return null; }';
    }
  },
});

export default defineConfig({
  plugins: forceCPU ? [cpuReference()] : [],
  worker: { plugins: () => forceCPU ? [cpuReference()] : [] },
  test: {
    include: ['bench/**/*.bench.ts'],
    fileParallelism: false,
    testTimeout: 120_000,
    provide: { forceCPU },
    browser: {
      enabled: true, headless: true,
      provider: playwright({ launchOptions: {
        args: process.env.WEBGL_ANGLE ? [`--use-angle=${process.env.WEBGL_ANGLE}`] : [],
      } }),
      instances: [{ browser: 'chromium' }],
      commands: {
        recordPreviewBenchmark: defineBrowserCommand(async (_, report: unknown) => {
          const path = resolve(process.env.PREVIEW_BENCH_OUTPUT ?? '../../artifacts/preview-performance/latest.json');
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
          console.log(`Preview benchmark: ${path}`);
        }),
      },
    },
  },
});
