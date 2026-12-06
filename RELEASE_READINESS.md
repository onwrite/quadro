# Quadro first-release readiness

Reviewed on 2026-12-06, starting from `7984ead`. This review covers the complete
0.1.0 editing workflows (including Filters, desktop `panel`/`stage` layouts, Crop
apply-on-release, auto-applying Resize with dimmed overflow preview, Compare original,
zoomed pan/zoom, and Sharpie freehand drawing), public entry points, installed archives,
browser integration, lifecycle/error behavior, package metadata, and release documentation.

**Technical validation passes. MIT licensing, repository metadata, and Quadro by Onwrite
at version `0.1.0` are confirmed. Public distribution requires the maintainer's explicit
instruction.** No packages have been published or release tags created by this work.

## Verified

| Area | Evidence |
| --- | --- |
| Build and types | `pnpm typecheck` builds all packages and the demo, then checks source and test TypeScript. |
| Core behavior | 129 passing tests for geometry, documents, filters, annotation transforms (including `PathAnnotation`), and history. |
| Browser adapter | 435 passing cases across Chromium, Firefox, and WebKit (0 skipped with `WEBGL_ANGLE=metal`), including actual pixels, PNGs, GPU/CPU filters and adjustments, freehand paths, workers, fallbacks, ownership, and interaction. |
| Embeddable UI | 327 passing cases across those three engines, including Sharpie freehand drawing, editing, crop/resize, filters, direct text, styles, keyboard/gesture cancellation, Revert, and lifecycle isolation. |
| Complete demo | 24 passing Chromium cases for native files, gestures, display density, downloads, and combined editing flows. |
| Installed packages | `pnpm check:packages` packs all three SDKs, installs only the local archives offline into a temporary consumer outside the workspace, and checks public entry files, `repository`/`homepage`/`bugs`/`keywords` metadata, and exact transitive versions. |
| Consumer API | Public imports work without a DOM. Declarations type-check with strict NodeNext and Bundler resolution. Internal source paths are not required. |
| Production consumer | A Vite build from installed archives emits a separate worker. Chromium, Firefox, and WebKit load that worker and complete text editing, rotation, brightness, PNG export, Revert, and Undo. |
| Licensing and assets | All SDK archives declare MIT and include the complete project license. The UI also includes its Tabler Icons MIT notice and integration guide. The demo photograph is excluded from SDK packages. |

The full correctness suite totals **915 cases** (0 skipped under `WEBGL_ANGLE=metal`). Package consumer smoke checks run
separately against the production build, using Chromium 156.0.8078.4, Firefox 157.0,
and WebKit 27.2 as reported by the installed Playwright builds. These are engine
test results, not a support guarantee for every Chrome/Firefox/Safari release or
physical device. The review environment was macOS, Node 26.14.0, pnpm 10.3.0,
TypeScript 7.0.2, Vitest 5.0.4, Playwright 1.64.1, and Vite 8.3.4.

## Fixed during preparation

Package builds previously left generated output from renamed/deleted modules in
`dist`, so archives contained obsolete UI modules such as `line-drawing.js` and
`resize.js`. SDK builds now clean their generated directory before compiling.
The package check seeds a stale file and verifies that it is absent after packing.
This changes generated artifacts, with no new runtime dependency or public API.

The root introduction, frozen milestone, demo interaction descriptions, and
preview-resolution documentation now describe the current implementation. The
[integration guide](packages/ui/INTEGRATION.md) covers sizing, imports, source
loading, export callbacks, teardown, CSP, browser requirements, and first-release
limits, and is included in the UI archive. A [draft changelog](CHANGELOG.md) records
the first release's accepted features.

Published guides keep links within their own package. References to repository-only
examples and benchmarks are labeled as repository paths, so installed documentation
does not link to missing files.

## Licensing

The maintainer selected MIT. The root [LICENSE](LICENSE) attributes the project to
Image Editor contributors, and all workspace manifests declare `MIT`. The package
check verifies that each SDK archive includes the exact full project license text.
Tabler Icons retain their separate attribution in the UI's third-party notice.

## Package identity and publication

Quadro is the product; Onwrite is the organization and npm scope. The maintainer
selected `@onwrite/quadro` as the complete editor, with `@onwrite/quadro-core` and
`@onwrite/quadro-browser` for lower-level use, all at version `0.1.0`.
Workspace dependencies, imports, scripts, documentation, and the
lockfile use that scope. The three SDK manifests configure public publish access and
point `repository`, `homepage`, and `bugs` to `https://github.com/onwrite/quadro`;
the private vanilla demo remains unpublished. Registry ownership and availability
have not been checked.

The maintainer must explicitly request publishing/tagging after reviewing the
prepared release. Registry authentication and permission to publish under the
`@onwrite` scope still need verification at publication time.

## Declared limits

The UI requires HTTPS or localhost and modern browser APIs, including Canvas 2D,
`createImageBitmap`, Shadow DOM, ResizeObserver, Pointer Events, container queries,
and native popovers. No polyfills are bundled. Workers and WebGL2 are optional;
their absence has tested CPU fallbacks.

Exports are a single 8-bit sRGB PNG; original metadata and animation are not
preserved. The browser determines input decoding and canvas/memory limits. Text is
single-line, built-in sans-serif. Strict style CSP needs host integration validation.
Real-device touch and manual screen-reader testing were not part of this review;
no minimum browser-version or accessibility-conformance certification is claimed.

The demo's production build has a chunk-size warning because its sample photograph
is inlined. That photograph is not included in the SDK archives or the isolated
consumer. It is a demo optimization, rather than a failure of the release checks.

## Repeat before publishing

The [CI workflow](.github/workflows/ci.yml) runs the build, type, test, and installed
archive checks on Ubuntu 24.04 with Node.js 24 for pull requests and pushes to
`main`. It can also be started manually. Confirm the hosted GitHub Actions run passes
on `main` and require the `Checks` status in branch protection before publishing.
Linux runners may skip native GPU cases; retain the separate native graphics
validation described below before publishing.

The workflow passes actionlint 1.7.12. Its commands also passed in an isolated
Ubuntu 24.04 arm64 container with Node.js 24.21.0, pnpm 10.3.0, and the matching
Playwright 1.64.1 image: 827 tests passed, eight GPU-specific cases skipped, and
installed-package editing/export checks passed in Chromium, Firefox, and WebKit.

```sh
pnpm install --frozen-lockfile
pnpm test:browser:install
pnpm check
pnpm check:packages
```

On macOS, `WEBGL_ANGLE=metal pnpm check` selects the native graphics backend used for
this review. Other environments can use the default backend and tested CPU fallback.
Use `pnpm check:packages --keep` to retain the consumer and archives for inspection.
On macOS, Firefox app data is isolated in ignored `artifacts/package-check-firefox-home`;
successful runs remove the temporary consumer while retaining that browser home.
This check validates technical consumption and license inclusion, not registry access.
When publication is authorized, inspect the final tarballs and publish the core,
browser, and UI packages in dependency order under the approved identity/version.
