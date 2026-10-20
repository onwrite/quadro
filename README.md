# Image Editor

An open-source, framework-agnostic image-editing SDK in its foundational stage.
The intended architecture combines an image-processing pipeline for transformations
and adjustments with a lightweight scene graph for annotations. Shared geometry,
serializable image documents, bounded undo/redo with transactions, pure image transform planning,
rectangle/line/text annotation drawing and hit-testing, Canvas 2D preview/PNG export,
and a framework-agnostic editor controller with annotation commands, selection,
transactional dragging, native pointer bindings, and source-image exposure, brightness, contrast, and saturation adjustments are implemented.
The controller processes adjusted previews and PNG exports in a Web Worker when supported.
Adjustment gestures can use a native WebGL2 color pass after Canvas 2D geometry,
with a CPU fallback. Source-quality rendering and PNG export remain Canvas 2D.
A ready-to-use interface is available in `@image-editor/ui`, with isolated styles,
per-instance lifecycle, and a PNG export callback.

## Development

Use pnpm 10.3.0 (pinned in `packageManager`) and Node.js 22 (22.12 or later),
24, or 26 and later, as specified in `package.json`.

```sh
pnpm install
pnpm test:browser:install
pnpm check
pnpm build
pnpm test:watch
pnpm demo
pnpm benchmark:preview
```

## Workspace

- `packages/core`: pure TypeScript geometry, immutable image documents and annotation scenes, history, and transform planning; no runtime dependencies, DOM, or framework imports.
- `packages/browser`: Canvas 2D rendering, PNG export, and editor control with scheduled previews and background pixel processing; depends only on the workspace core package at runtime.
- `packages/ui`: an embeddable, framework-free editor with a small mount/load/destroy API, native Shadow DOM isolation, and existing editing controls. Depends only on the browser and core packages. See [the UI guide](packages/ui/README.md).
- `examples/vanilla`: a private host for the UI package, adding page content, a generated sample, and PNG downloads. See [the demo guide](examples/vanilla/README.md).
- `tsconfig.base.json`: shared strict compiler settings; the core compiles against ES2022 without DOM types.
- `pnpm-workspace.yaml`: package discovery and one root lockfile.

TypeScript emits the SDK's ES modules and declarations directly. The example uses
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

The public entry points are `@image-editor/core`, `@image-editor/browser`, and `@image-editor/ui`;
internal modules are not package exports. See [the core API](packages/core/README.md)
and [the Canvas adapter](packages/browser/README.md) for conventions and examples.
Build before importing a package from another workspace package.

Packing the core package runs its build automatically, so a fresh checkout produces
an archive containing the exported JavaScript and declarations:

```sh
pnpm --dir packages/core pack --pack-destination ../../artifacts
```

Rotation handles, further pixel adjustments, theming, and framework adapters are future work.
