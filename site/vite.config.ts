import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { docsHtml, renderFrameworkCode } from './src/docs-content.js';

// The site shows the version of the editor it embeds, so a release only bumps the packages.
const { version } = JSON.parse(readFileSync(new URL('../packages/ui/package.json', import.meta.url), 'utf8')) as { version: string };

/** Writes the docs into index.html so crawlers that don't run JavaScript can read them. */
function prerenderDocs(): Plugin {
  const slots = [
    ['<div class="docs-content" data-docs-content></div>', `<div class="docs-content" data-docs-content>${docsHtml}</div>`],
    ['<code data-fw-code></code>', `<code data-fw-code>${renderFrameworkCode('vanilla').highlighted}</code>`],
  ] as const;
  return {
    name: 'quadro-prerender-docs',
    transformIndexHtml(html) {
      for (const [slot, filled] of slots) {
        if (!html.includes(slot)) throw new Error(`Docs prerender slot not found: ${slot}`);
        html = html.replace(slot, () => filled);
      }
      if (!html.includes('__QUADRO_VERSION__')) throw new Error('Version placeholder not found in index.html.');
      return html.replaceAll('__QUADRO_VERSION__', version);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [prerenderDocs()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
