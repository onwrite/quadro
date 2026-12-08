# Quadro

Quadro is an open-source, framework-independent image-editing SDK by onwrite, with
an embeddable interface. The first release covers loading images,
cropping (with aspect-ratio presets), rotating, flipping, resizing, adjusting
brightness/contrast/saturation/exposure, applying filter looks, freehand marker drawing,
rectangles, lines, direct text on the image, compare original, zoom/pan, undo/redo,
revert, and PNG export. The original image remains unchanged.

`@onwrite/quadro` provides the complete editor through `mountEditor`, `loadImage`,
and `destroy`. It uses Shadow DOM for isolated styles and gives the host a PNG export
callback. Mount options choose its crop presets, a crop-only mode for dialogs, a Close
button for editors in a dialog, and replacement labels for translation. The core document model is serializable and has no runtime dependencies;
rendering and interaction stay in the browser adapter. Canvas 2D defines preview and
export semantics. Workers and an optional native WebGL2 color pass improve adjustment
feedback with CPU fallbacks.

See [integration and browser requirements](packages/ui/INTEGRATION.md) and
[release readiness](RELEASE_READINESS.md). Quadro is licensed under MIT.

Install the complete editor with:

```sh
pnpm add @onwrite/quadro
```

```ts
import { mountEditor } from '@onwrite/quadro';
```

onwrite is the organization and npm scope; Quadro is the product. The complete
editor lives in `@onwrite/quadro`. Its lower-level document and browser APIs are
available separately as `@onwrite/quadro-core` and `@onwrite/quadro-browser`.

## Development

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
directory, independently of the user's installed Firefox. This isolates tests from
the [Playwright 1.64 macOS profile issue](https://github.com/microsoft/playwright/issues/42768).
Vitest transpiles TypeScript without checking its types. The workspace
pins TypeScript 7.0.2; an editor using another compiler version can report different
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
permissions. Older runs for the same pull request or branch are canceled.

The browser and UI suites cover Chromium, Firefox, and WebKit; the demo suite uses
Chromium. Native GPU tests may skip on runners without suitable graphics support;
CPU rendering and fallback checks still run. Keep the native GPU checks on a
machine with supported graphics before release. Browser installation follows
[Playwright's CI guidance](https://playwright.dev/docs/ci).

Require the `Checks` status in GitHub branch protection/rulesets to keep `main`
green. This workflow validates changes; publishing remains an explicit maintainer action.

## License

The project uses the [MIT license](LICENSE), with `MIT` package metadata. The UI's
Tabler Icons attribution is preserved in its [third-party notices](packages/ui/THIRD_PARTY_NOTICES.md).
