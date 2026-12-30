# Quadro

[![npm version](https://img.shields.io/npm/v/@onwrite/quadro)](https://www.npmjs.com/package/@onwrite/quadro)
[![gzip size](https://deno.bundlejs.com/badge?q=@onwrite/quadro)](https://bundlejs.com/?q=@onwrite/quadro)
[![MIT license](https://img.shields.io/npm/l/@onwrite/quadro)](LICENSE)

A drop-in image editor for any web app. Your users crop, adjust, filter, and draw;
your app gets a full-resolution PNG.

**[Try it in the playground](https://quadro.onwrite.app/#playground)** ·
[Docs](https://quadro.onwrite.app/#quickstart) ·
[npm](https://www.npmjs.com/package/@onwrite/quadro) ·
[Changelog](CHANGELOG.md)

![The Quadro editor with the crop tool open on a photo of a mountain lake](docs/images/editor.jpg)

<sub>Photo by [Manjeet Singh](https://unsplash.com/@cinemj) on Unsplash.</sub>

- **One function call.** `mountEditor` puts the whole editor in any element, so it works
  with React, Vue, Svelte, or plain JavaScript.
- **No third-party runtime dependencies.** 63–66 KB of JavaScript gzipped, depending on
  your bundler's minifier, plus a 15 KB gzipped rendering worker.
- **Styles don't leak.** The editor renders inside a Shadow DOM, so its CSS and your
  page's stay apart.
- **Built for upload dialogs.** A crop-only mode, your own aspect-ratio presets, and
  replaceable labels for translation.
- **The original stays untouched.** Every edit can be undone, and export renders a new
  PNG from the original pixels.
- **MIT licensed.**

## Install

```sh
npm install @onwrite/quadro
```

## Usage

Give the editor an element with a height of at least 620px (360px for a crop-only editor):

```html
<div id="editor" style="height: 720px"></div>
```

```ts
import { mountEditor } from '@onwrite/quadro';

const editor = mountEditor(document.querySelector<HTMLElement>('#editor')!, {
  onExport({ blob, filename }) {
    // Upload the PNG, store it, or download it.
  },
});

// Load a File or Blob yourself, or let users open, drop, or paste one:
await editor.loadImage(file);

// When you remove the editor from your app:
editor.destroy();
```

The docs have recipes for [React, Vue, and Svelte](https://quadro.onwrite.app/#frameworks)
and for [crop-on-upload and full-screen dialogs](https://quadro.onwrite.app/#dialogs).
The [UI guide](packages/ui/README.md) lists every option, and the
[integration guide](packages/ui/INTEGRATION.md) covers sizing, bundlers, CSP, and
browser requirements.

## Features

- Crop with aspect-ratio presets, rotate, flip, and resize
- Brightness, contrast, saturation, and exposure
- Filter looks with a strength control
- Backgrounds behind the image, with padding, rounded corners, and a shadow
- Marker drawing, rectangles, lines, and text on the image
- Compare with the original, zoom and pan, undo/redo, and revert
- Keyboard support: move and resize the crop frame, and select, edit, or delete annotations
- Full-resolution PNG export

## Limits

- Exports a single 8-bit sRGB PNG with transparency. EXIF metadata, animation, and color
  profiles are not kept.
- Text annotations are single-line, in the built-in sans-serif.
- Needs a modern browser over HTTPS or `localhost`, and bundles no polyfills. Automated
  tests run in desktop Chromium, Firefox, and WebKit; they don't cover real mobile devices.

## How it works

Edits live in a serializable document; the original image is never modified. The preview
and the export follow the same Canvas 2D rendering rules, so what users see is what your app
gets. To keep adjustments responsive, a worker processes color off the main thread, and large
previews use a WebGL2 color pass when it is available, with a CPU fallback.

## Packages

| Package | Use it for |
| --- | --- |
| [`@onwrite/quadro`](packages/ui) | The complete editor. |
| [`@onwrite/quadro-core`](packages/core) | The document model, geometry, and undo history. No dependencies and no DOM. |
| [`@onwrite/quadro-browser`](packages/browser) | Canvas rendering, PNG export, and the editor controller, for building your own UI. |

Quadro is made by [onwrite](https://onwrite.app). onwrite is the organization and npm
scope; Quadro is the product.

## Development

Release steps are in the [release checklist](RELEASE_READINESS.md).

Use pnpm 10.3.0 (pinned in `packageManager`) and Node.js 22 (22.12 or later),
24, or 26 and later, as specified in `package.json`.

```sh
pnpm install
pnpm test:browser:install
pnpm check
pnpm check:packages
pnpm build
pnpm test:watch
pnpm demo
pnpm benchmark:preview
```

## Workspace

- `packages/core`: pure TypeScript geometry, immutable image documents and annotation scenes, history, and transform planning; no runtime dependencies, DOM, or framework imports.
- `packages/browser`: Canvas 2D rendering, PNG export, and editor control with scheduled previews and background pixel processing; depends only on the workspace core package at runtime.
- `packages/ui`: an embeddable, framework-free editor with a small mount/load/destroy API, native Shadow DOM isolation, and existing editing controls. Depends only on the browser and core packages. See [the UI guide](packages/ui/README.md).
- `examples/vanilla`: a private host for the UI package, adding page content, a bundled sample photograph, and PNG downloads. See [the demo guide](examples/vanilla/README.md).
- `tsconfig.base.json`: shared strict compiler settings; the core compiles against ES2022 without DOM types.
- `pnpm-workspace.yaml`: package discovery and one root lockfile.

SDK builds clean their generated output before TypeScript emits ES modules and
declarations, so removed modules do not remain in package archives. The example uses
Vite for its development server and production bundle; the SDK has no bundler dependency.
TypeScript, Vite, Vitest, its Playwright browser provider, Playwright, and Node type
definitions for the test launchers are development dependencies. Core tests run in Node; SDK browser tests
check actual pixels, decoded PNGs, and worker behavior in headless Chromium, Firefox,
and WebKit. The UI suite uses those three engines as well. The demo integration suite
runs in Chromium, including its density emulation.
`test:browser:install` installs the three test engines. `typecheck` also checks
test code. Test and typecheck scripts build workspace dependencies first, so they
work from a fresh checkout without stale core artifacts.

Run `pnpm check` before committing: it checks source and test types, then runs all
four test suites, including the demo's native file/drag/download integration tests.
On macOS, Firefox tests keep app data in each package's ignored `.vitest/firefox-home`
directory, independently of the user's installed Firefox. This began as a workaround for
a [macOS profile issue](https://github.com/microsoft/playwright/issues/42768) that
Playwright 1.65 fixed.
Vitest transpiles TypeScript without checking its types. The root `package.json` pins the
TypeScript version; an editor using another compiler version can report different
diagnostics, so keep its TypeScript language service aligned with the workspace.

The opt-in preview benchmark records timings separately from correctness tests.
See [the benchmark guide](packages/browser/bench/README.md) for workloads, graphics
backend selection, CPU comparisons, and measurement limits.

The public entry points are `@onwrite/quadro`, `@onwrite/quadro-core`, and
`@onwrite/quadro-browser`; internal modules are not package exports.
See [the core API](packages/core/README.md)
and [the Canvas adapter](packages/browser/README.md) for conventions and examples.
Build before importing a package from another workspace package.

Every SDK's prepack hook builds its dependencies and generated output. To validate
the actual archives from a clean consumer outside the workspace:

```sh
pnpm check:packages
# Keep the isolated consumer and tarballs for inspection:
pnpm check:packages --keep
```

This uses only local tarballs and an offline install. It checks transitive dependency
versions, missing/stale files, public imports without a DOM, declarations with both
NodeNext and Bundler resolution, MIT license inclusion, third-party notices, and a
Vite production build that emits the rendering worker. It also serves that production consumer and checks
text editing, rotation, adjustments, PNG export, Revert, and Undo in Chromium,
Firefox, and WebKit. It does not publish anything.

## Continuous integration

[GitHub Actions](.github/workflows/ci.yml) runs on pull requests, pushes to `main`,
and manual dispatch. One Ubuntu 24.04 job uses Node.js 24 and the pnpm version in
`package.json`, installs the frozen lockfile and Playwright's browsers/system
dependencies, then runs `pnpm check` and `pnpm check:packages` in sequence.
The pnpm store is cached against the lockfile; generated builds are always fresh.
Actions are pinned to release commits, and the workflow has read-only repository
permissions. A new push to a pull request cancels its older run; every commit pushed to
`main` is checked. The [documentation site](.github/workflows/pages.yml) deploys after
those checks pass on the latest commit. [Dependabot](.github/dependabot.yml) proposes
dependency and action updates weekly.

The browser and UI suites cover Chromium, Firefox, and WebKit; the demo suite uses
Chromium. Native GPU tests may skip on runners without suitable graphics support;
CPU rendering and fallback checks still run. Keep the native GPU checks on a
machine with supported graphics before release. Browser installation follows
[Playwright's CI guidance](https://playwright.dev/docs/ci).

A repository ruleset lets changes reach `main` only through a pull request with a passing
`Checks` run, and nobody can bypass it. This workflow validates changes; publishing
remains an explicit maintainer action.

## License

The project uses the [MIT license](LICENSE), with `MIT` package metadata. The UI's
Tabler Icons attribution is preserved in its [third-party notices](packages/ui/THIRD_PARTY_NOTICES.md).
