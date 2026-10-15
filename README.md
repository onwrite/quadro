# Image Editor

An open-source, framework-agnostic image-editing SDK in its foundational stage.
The intended architecture combines an image-processing pipeline for transformations
and adjustments with a lightweight scene graph for annotations. Shared geometry,
serializable image documents, bounded undo/redo, and pure image transform planning
are implemented.

## Development

Use pnpm 10.3.0 (pinned in `packageManager`) and Node.js 22 (22.12 or later),
24, or 26 and later, as specified in `package.json`.

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm test:watch
```

## Workspace

- `packages/core`: pure TypeScript geometry, immutable image documents, history, and transform planning; no runtime dependencies, DOM, or framework imports.
- `tsconfig.base.json`: shared strict compiler settings; the core compiles against ES2022 without DOM types.
- `pnpm-workspace.yaml`: package discovery and one root lockfile.

TypeScript emits ES modules and declarations directly. No bundler or monorepo task
runner is needed at this stage. TypeScript and Vitest are the only direct development
dependencies. Vitest runs the focused tests in Node; `typecheck` also checks test code.

The single public entry point is `@image-editor/core`; internal modules are not
package exports. See [the core API](packages/core/README.md) for conventions,
behavior, and examples. Build before importing the package from another workspace package.

Packing the core package runs its build automatically, so a fresh checkout produces
an archive containing the exported JavaScript and declarations:

```sh
pnpm --dir packages/core pack --pack-destination ../../artifacts
```

Pixel rendering, pixel adjustments, annotations, UI components, and framework
adapters are future work.
