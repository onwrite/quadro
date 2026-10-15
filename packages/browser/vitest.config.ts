import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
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
