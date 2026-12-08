import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';

// Install actual archives outside the workspace so links cannot hide missing files.
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = await mkdtemp(join(tmpdir(), 'image-editor-packages-'));
const archives = join(directory, 'archives');
const consumer = join(directory, 'consumer');
const pnpm = process.env.npm_execpath ?? 'pnpm';
const pnpmIsScript = /\.[cm]?js$/.test(pnpm);
let passed = false;

function run(command, args, cwd = root) {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
}

function runPnpm(args, cwd = root) {
  run(pnpmIsScript ? process.execPath : pnpm, pnpmIsScript ? [pnpm, ...args] : args, cwd);
}

try {
  await mkdir(archives);
  await mkdir(consumer);
  const license = await readFile(join(root, 'LICENSE'), 'utf8');
  const packages = [];
  for (const key of ['core', 'browser', 'ui']) {
    const path = join(root, 'packages', key);
    const manifest = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'));
    const archive = join(archives, `${key}.tgz`);
    // Packing must remove output from deleted modules, even after an incremental build.
    await mkdir(join(path, 'dist'), { recursive: true });
    await writeFile(join(path, 'dist/package-check-stale.js'), '// Simulated deleted module.\n');
    runPnpm(['pack', '--out', archive], path);
    packages.push({ key, name: manifest.name, version: manifest.version, archive });
  }
  const [core, browser, ui] = packages;
  const dependencies = Object.fromEntries(packages.map(pkg => [pkg.name, `file:${pkg.archive}`]));
  await writeFile(join(consumer, 'package.json'), JSON.stringify({
    private: true, type: 'module', dependencies, pnpm: { overrides: dependencies },
  }, null, 2));
  runPnpm(['install', '--offline', '--ignore-scripts', '--store-dir', join(directory, 'store')], consumer);

  for (const pkg of packages) {
    const installed = join(consumer, 'node_modules', pkg.name);
    assert(!(await realpath(installed)).startsWith(root), `${pkg.name} must not resolve into the workspace`);
    const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
    assert.equal(manifest.name, pkg.name);
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.publishConfig?.access, 'public', `${pkg.name} must publish as a public package`);
    assert.equal(manifest.license, 'MIT', `${pkg.name} must declare its MIT license`);
    assert.equal(await readFile(join(installed, 'LICENSE'), 'utf8'), license,
      `${pkg.name} must include the project's full license text`);
    assert(!existsSync(join(installed, 'dist/package-check-stale.js')), `${pkg.name} packed stale build output`);
    assert.equal(manifest.type, 'module');
    for (const entry of [manifest.exports['.'].import, manifest.exports['.'].types]) {
      assert((await stat(join(installed, entry))).isFile(), `${pkg.name} is missing ${entry}`);
    }
    const expected = pkg.key === 'core' ? [] : pkg.key === 'browser' ? [core.name] : [core.name, browser.name];
    assert.deepEqual(Object.keys(manifest.dependencies ?? {}).sort(), expected.sort());
    for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
      assert(!version.startsWith('workspace:'), `${pkg.name} retained a workspace dependency`);
      assert.equal(version, packages.find(dependency => dependency.name === name).version,
        `${pkg.name} must reference the packed version of ${name}`);
    }
    if (pkg.key === 'ui') {
      await stat(join(installed, 'THIRD_PARTY_NOTICES.md'));
      await stat(join(installed, 'INTEGRATION.md'));
    }
  }
  await stat(join(consumer, 'node_modules', browser.name, 'dist/render.worker.js'));

  await writeFile(join(consumer, 'imports.mjs'), `
import assert from 'node:assert/strict';
import { createImageDocument } from ${JSON.stringify(core.name)};
import { createEditorController, createCanvasRenderer } from ${JSON.stringify(browser.name)};
import { mountEditor } from ${JSON.stringify(ui.name)};
assert.equal(typeof createImageDocument, 'function');
assert.equal(typeof createEditorController, 'function');
assert.equal(typeof createCanvasRenderer, 'function');
assert.equal(typeof mountEditor, 'function');
`);
  run(process.execPath, ['imports.mjs'], consumer);

  await writeFile(join(consumer, 'index.html'), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Packed editor smoke test</title>
<style>body{margin:0;background:#202222;color:white;font-family:sans-serif}#editor{height:90vh;min-height:620px}output{padding:12px;display:block}</style>
<div id="editor"></div><output id="result">No export yet</output><script type="module" src="/main.ts"></script></html>`);
  await writeFile(join(consumer, 'main.ts'), `
import { mountEditor } from ${JSON.stringify(ui.name)};
import type { ImageEditor, ImageEditorCropPreset, ImageEditorExport, ImageEditorLabels, ImageEditorOptions } from ${JSON.stringify(ui.name)};
import { createImageDocument } from ${JSON.stringify(core.name)};
import type { EditorController, CanvasRenderer } from ${JSON.stringify(browser.name)};
// Consumer declarations must resolve transitively without workspace source paths.
export type ConsumerTypes = [EditorController, CanvasRenderer, ReturnType<typeof createImageDocument>];
// The crop-dialog options must type-check against the published declarations.
const presets: readonly ImageEditorCropPreset[] = [{ label: 'Original', ratio: 'original' }, { label: '1.91:1', ratio: 1200 / 630 }];
const labels: Partial<ImageEditorLabels> = { done: 'Crop & upload', cropApplied: 'Cropped to {width} × {height}.' };
export const cropDialog: ImageEditorOptions = { onExport() {}, cropOnly: true, cropPresets: presets, labels };
export const editorDialog: ImageEditorOptions = { onExport() {}, onClose() {}, labels: { close: 'Fechar' } };
const options: ImageEditorOptions = {
  async onExport({ blob, filename }: ImageEditorExport) {
    const image = await createImageBitmap(blob);
    try { document.querySelector('output')!.textContent = filename + ' · ' + blob.type + ' · ' + image.width + ' × ' + image.height; }
    finally { image.close(); }
  },
};
const editor: ImageEditor = mountEditor(document.querySelector<HTMLElement>('#editor')!, options);
const source = document.createElement('canvas');
source.width = 64; source.height = 48;
const context = source.getContext('2d')!;
context.fillStyle = '#5078a0'; context.fillRect(0, 0, 64, 48);
context.fillStyle = '#efbd7f'; context.fillRect(0, 0, 24, 24);
await editor.loadImage(source, 'package-check.png');
window.addEventListener('pagehide', () => editor.destroy(), { once: true });
`);
  await writeFile(join(consumer, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM'], strict: true, noEmit: true, skipLibCheck: false },
    include: ['main.ts'],
  }, null, 2));
  const compiler = join(root, 'node_modules/typescript/bin/tsc');
  for (const [module, resolution] of [['NodeNext', 'NodeNext'], ['ESNext', 'Bundler']]) {
    run(process.execPath, [compiler, '-p', 'tsconfig.json', '--module', module, '--moduleResolution', resolution], consumer);
  }
  run(process.execPath, [join(root, 'examples/vanilla/node_modules/vite/bin/vite.js'), 'build'], consumer);
  const assets = await readdir(join(consumer, 'dist/assets'));
  assert(assets.some(name => /^render\.worker-.+\.js$/.test(name)), 'The production build must emit the rendering worker');

  const { preview } = await import(new URL('../examples/vanilla/node_modules/vite/dist/node/index.js', import.meta.url));
  const server = await preview({ root: consumer, configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  try {
    // macOS protects special folders Firefox creates in its home. Keep that app
    // data in ignored artifacts, like the existing Vitest suites, outside cleanup.
    const firefoxHome = join(root, 'artifacts/package-check-firefox-home');
    if (process.platform === 'darwin') await mkdir(firefoxHome, { recursive: true });
    for (const engine of [chromium, firefox, webkit]) {
      const options = engine === firefox && process.platform === 'darwin'
        ? { env: { ...process.env, CFFIXED_USER_HOME: firefoxHome } } : {};
      const browser = await engine.launch({ headless: true, ...options });
      try {
        const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(server.resolvedUrls.local[0]);
        await page.getByRole('button', { name: 'Annotate', exact: true }).click();
        await page.getByRole('button', { name: 'Text', exact: true }).click();
        await page.getByRole('textbox', { name: 'Edit text on image', exact: true }).fill('Packed text');
        await page.getByRole('textbox', { name: 'Edit text on image', exact: true }).press('Enter');
        await page.getByRole('button', { name: 'Crop', exact: true }).click();
        await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
        await page.getByRole('button', { name: 'Finetune', exact: true }).click();
        await page.getByRole('slider', { name: 'Brightness', exact: true }).press('ArrowRight');
        const exportImage = async dimensions => {
          await page.getByRole('button', { name: 'Done, export PNG', exact: true }).click();
          await page.waitForFunction(expected => document.querySelector('output')?.textContent === expected,
            `package-check-edited.png · image/png · ${dimensions}`);
        };
        await exportImage('48 × 64');
        assert.equal(page.workers().length, 1, 'The installed production worker must stay available');
        assert.match(page.workers()[0].url(), /render\.worker-.+\.js$/);
        await page.getByRole('button', { name: 'Revert all changes', exact: true }).click();
        await exportImage('64 × 48');
        assert.equal(await page.locator('[data-count]').textContent(), '0');
        await page.getByRole('button', { name: 'Undo', exact: true }).click();
        await exportImage('48 × 64');
        assert.equal(await page.locator('[data-count]').textContent(), '1');
        assert.deepEqual(errors, []);
        console.log(`${engine.name()} ${browser.version()}: installed production worker, editing, PNG export, Revert, and Undo passed.`);
      } finally { await browser.close(); }
    }
  } finally { await server.close(); }
  passed = true;
  console.log('Package checks passed: isolated installation, server-safe imports, declarations, production build, and three-browser editing/export.');
} finally {
  if (passed && !process.argv.includes('--keep')) await rm(directory, { recursive: true, force: true });
  else console.log(`Package-check fixture retained at ${directory}`);
}
