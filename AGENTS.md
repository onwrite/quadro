# Project: Open Source Image Editor

## Overview

We are building a lightweight, performant, open-source
alternative to Pintura.js.

The project is an embeddable image-editing SDK with a
polished, ready-to-use interface.

The core must be framework-agnostic, allowing integration
with React, Vue, Svelte, and vanilla JavaScript.

## Engineering Principles

1. Prefer simplicity over unnecessary abstractions.
2. Prioritize correctness, reliability, and performance.
3. Keep runtime dependencies minimal.
4. Prefer native browser APIs when appropriate.
5. Write readable, maintainable TypeScript.
6. Avoid premature optimization.
7. Measure performance before optimizing.
8. Implement features incrementally.
9. Do not introduce speculative functionality.
10. Keep the public API small and predictable.

## Architecture

The editor uses a hybrid architecture:

- An image-processing pipeline for transformations,
  cropping, resizing, and pixel adjustments.
- A lightweight scene graph for annotations, text,
  shapes, and other interactive objects.

The architecture consists of four main systems:

1. Document Model
2. Rendering Engine
3. Editor Controller
4. User Interface

These systems should remain loosely coupled.

## Document Model

- The original image must never be modified.
- Document state must be serializable.
- Rendering must not mutate document state.
- Editing operations must support undo/redo.
- Browser-specific resources must not be stored
  directly in the document.

## Coordinate Systems

The engine uses three coordinate spaces:

- Source: Original image coordinates.
- Output: Coordinates after image transformations.
- Viewport: Coordinates used for display and interaction.

Annotations use output-image coordinates.

When image geometry changes, annotations should remain
anchored to the underlying image content whenever possible.

Viewport transformations must never modify document state.

## Rendering

- Use Canvas 2D for the initial implementation.
- Keep rendering independent of UI frameworks.
- Preview rendering should prioritize responsiveness.
- Export rendering should preserve image quality.
- Preview and export must follow identical
  transformation semantics.

Do not introduce WebGL or WebGPU without demonstrated need.

## Testing Philosophy

Write only tests that provide meaningful confidence.

Prioritize:

- Critical geometry calculations.
- Coordinate transformations.
- Document operations.
- Undo/redo behavior.
- Image rendering and export correctness.
- Important regressions.

Avoid:

- Testing trivial implementation details.
- Duplicating tests.
- Excessive mocking.
- Testing third-party library behavior.
- Pursuing arbitrary coverage percentages.

Prefer a small, reliable test suite over hundreds of
low-value tests.

## Development Workflow

1. Implement one small feature at a time.
2. Keep changes focused.
3. Avoid unrelated refactoring.
4. Run relevant tests after changes.
5. Run TypeScript checks.
6. Explain significant architectural decisions.
7. Do not add dependencies without justification.
8. Do not implement features beyond the requested scope.

## Technology

- TypeScript
- pnpm workspaces
- Vitest
- Canvas 2D
- React (future UI package)

The core must have no runtime dependencies initially.

## Current Milestone

Implement the foundational geometry module.

Scope:

- Points
- Rectangles
- 2D affine matrices
- Coordinate transformations
- Focused unit tests

Do not implement rendering, UI components, plugins,
or image-editing features yet.
