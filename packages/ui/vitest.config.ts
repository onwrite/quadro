import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Isolate Firefox's app data on macOS; see the browser SDK's launcher comment.
const firefoxHome = fileURLToPath(new URL('./.vitest/firefox-home/', import.meta.url));
if (process.platform === 'darwin') mkdirSync(firefoxHome, { recursive: true });
const firefoxLaunchOptions = process.platform === 'darwin'
  ? { env: { ...process.env, CFFIXED_USER_HOME: firefoxHome } } : {};

export default defineConfig({
  // Test the workspace packages' source, not their last build, so a change to the core or
  // browser SDK is always what these tests exercise.
  resolve: {
    alias: [
      { find: /^@onwrite\/quadro-core$/, replacement: fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) },
      { find: /^@onwrite\/quadro-browser$/, replacement: fileURLToPath(new URL('../browser/src/index.ts', import.meta.url)) },
    ],
  },
  test: {
    // Files using native mouse/keyboard input must not interrupt each other's capture.
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      viewport: { width: 1280, height: 900 },
      instances: [
        { browser: 'chromium', provider: playwright({ launchOptions: {
          args: process.env.WEBGL_ANGLE ? [`--use-angle=${process.env.WEBGL_ANGLE}`] : [],
        } }) },
        { browser: 'firefox', provider: playwright({ launchOptions: firefoxLaunchOptions }) },
        { browser: 'webkit' },
      ],
      commands: {
        uiPointer: defineBrowserCommand(async ({ page, frame }, action: 'down' | 'move' | 'up' | 'release' | 'double', x = 0, y = 0) => {
          if (action === 'release') { await page.mouse.up(); return; }
          const box = await (await frame()).locator('[data-preview]').boundingBox();
          if (!box) throw new Error('Editor canvas must be visible.');
          if (action === 'double') { await page.mouse.dblclick(box.x + x, box.y + y); return; }
          await page.mouse.move(box.x + x, box.y + y);
          if (action === 'down') await page.mouse.down();
          else if (action === 'up') await page.mouse.up();
        }),
        // A one-finger drag through points relative to the preview, as real touch input. Playwright drags
        // only with a mouse, so this drives Chromium's DevTools protocol and is unavailable elsewhere.
        uiTouch: defineBrowserCommand(async ({ page, frame }, points: readonly { x: number; y: number }[]) => {
          if (page.context().browser()?.browserType().name() !== 'chromium') throw new Error('Touch input needs Chromium.');
          const box = await (await frame()).locator('[data-preview]').boundingBox();
          if (!box) throw new Error('Editor canvas must be visible.');
          const session = await page.context().newCDPSession(page);
          try {
            const at = (index: number) => [{ x: box.x + points[index]!.x, y: box.y + points[index]!.y }];
            await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
            for (let index = 1; index < points.length; index++) {
              await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(index) });
            }
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          } finally { await session.detach(); }
        }),
      },
    },
  },
});
