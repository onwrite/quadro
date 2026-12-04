# Quadro changelog

## 0.1.0 — unreleased

- Framework-independent core, Canvas browser adapter, and embeddable Shadow DOM UI.
- Immutable image documents, affine geometry, coordinate conversion, and bounded undo/redo.
- Crop over the whole image, applied on release, with Center crop to bring it into view, plus quarter-turn
  rotation, displayed-axis flips, and output resizing with aspect locking.
- Exposure, brightness, contrast, and saturation adjustments with source-quality PNG export.
- Eight filter looks (Vivid, Warm, Cool, Fade, Film, Mono, Noir, Dramatic) with adjustable
  strength and live thumbnails, applied before the adjustments.
- Repeated rectangle/line drawing, selection, movement, corner/endpoint editing, and removal.
- Direct text editing on the image, single-line text sizing, and paint controls.
- Color picker with opacity, palette colors, and persistent shape style choices.
- Two desktop layouts, chosen with the `layout` mount option: `panel` (default), with tools
  and controls in one panel beside the image, and `stage`, with tools on the left and
  controls in a strip under the image.
- Preview zoom, responsive controls, and an undoable Revert action.
- Background rendering with bounded preview work and CPU fallbacks for unavailable acceleration.
- Clean package builds and isolated archive installation/production checks.
- MIT licensing, including the full project license in all SDK archives.

The complete editor is `@onwrite/quadro`, with `@onwrite/quadro-core` and
`@onwrite/quadro-browser` available for lower-level use. Onwrite is the organization
behind Quadro.
