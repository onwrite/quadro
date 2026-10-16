import { defineBrowserCommand, playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import type { CDPSession, Page } from 'playwright';

const densitySessions = new WeakMap<Page, CDPSession>();

export default defineConfig({
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      viewport: { width: 1280, height: 900 },
      instances: [{ browser: 'chromium' }],
      commands: {
        demoDensity: defineBrowserCommand(async ({ page }, density: number) => {
          let session = densitySessions.get(page);
          if (density === 1) {
            await session?.detach();
            densitySessions.delete(page);
            return;
          }
          const viewport = page.viewportSize();
          if (!viewport) throw new Error('Demo test viewport is unavailable.');
          if (!session) {
            session = await page.context().newCDPSession(page);
            densitySessions.set(page, session);
          }
          await session.send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: density, mobile: false });
          // Chromium's metrics override needs a media refresh to emit resolution events.
          await page.emulateMedia({ media: 'screen' });
        }),
        demoPointer: defineBrowserCommand(async ({ page, frame }, action: 'down' | 'move' | 'up' | 'release', x = 0, y = 0) => {
          if (action === 'release') { await page.mouse.up(); return; }
          const box = await (await frame()).locator('[data-preview]').boundingBox();
          if (!box) throw new Error('Demo canvas must be visible.');
          await page.mouse.move(box.x + x, box.y + y);
          if (action === 'down') await page.mouse.down();
          else if (action === 'up') await page.mouse.up();
        }),
        downloadDemo: defineBrowserCommand(async ({ page, frame }) => {
          const pending = page.waitForEvent('download');
          await (await frame()).getByRole('button', { name: 'Done, export PNG' }).click();
          const download = await pending;
          const stream = await download.createReadStream();
          if (!stream) throw new Error('Download stream is unavailable.');
          const bytes: number[] = [];
          for await (const chunk of stream) bytes.push(...chunk);
          return { name: download.suggestedFilename(), bytes };
        }),
      },
    },
  },
});
