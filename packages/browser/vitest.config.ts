import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Isolate Firefox's app data as well as its profile on macOS. Before Playwright
// 1.65, its Firefox otherwise consulted the user's TCC-protected Firefox directory.
// https://github.com/microsoft/playwright/issues/42768
const firefoxHome = fileURLToPath(new URL('./.vitest/firefox-home/', import.meta.url));
if (process.platform === 'darwin') mkdirSync(firefoxHome, { recursive: true });
const firefoxLaunchOptions = process.platform === 'darwin'
  ? { env: { ...process.env, CFFIXED_USER_HOME: firefoxHome } } : {};

export default defineConfig({
  // Test the core package's source, not its last build, so a core change is always what these
  // tests exercise.
  resolve: {
    alias: [
      { find: /^@onwrite\/quadro-core$/, replacement: fileURLToPath(new URL('../core/src/index.ts', import.meta.url)) },
    ],
  },
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [
        { browser: 'chromium', provider: playwright({ launchOptions: {
          args: process.env.WEBGL_ANGLE ? [`--use-angle=${process.env.WEBGL_ANGLE}`] : [],
        } }) },
        { browser: 'firefox', provider: playwright({ launchOptions: firefoxLaunchOptions }) },
        { browser: 'webkit' },
      ],
      commands: {
        annotationPointer: defineBrowserCommand(async ({ page, frame }, action: 'move' | 'down' | 'up' | 'release', x = 0, y = 0, button: 'left' | 'right' = 'left') => {
          if (action === 'release') {
            await page.mouse.up({ button });
            return;
          }
          const bounds = await (await frame()).locator('[data-pointer-canvas]').boundingBox();
          if (bounds === null) throw new Error('Pointer test canvas must be visible.');
          await page.mouse.move(bounds.x + x, bounds.y + y);
          if (action === 'down') await page.mouse.down({ button });
          else if (action === 'up') await page.mouse.up({ button });
        }),
      },
    },
  },
});
