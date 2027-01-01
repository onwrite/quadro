# Quadro changelog

## 0.4.1 — 2027-01-01

A roomier tool menu on desktop. Existing integrations need no changes.

- In the `panel` layout, the tools stack in a labelled column at the right edge instead of a row of
  tabs above the controls, where six names no longer had room. The image area is 88px narrower, and
  the image name and size in the top bar now need an editor about 1280px wide, up from about 1190px.

## 0.4.0 — 2026-12-27

A Background tool. Editors mounted with `mountEditor` keep working unchanged; the core and browser
packages have one type change, noted below.

- Background tool: places the image on one of eight built-in backgrounds, with sliders for
  padding, rounded corners, and shadow. The padding enlarges the exported PNG; Resize sets the
  final size, background included. Crop still shows and crops the image alone.
- Core: `ImageDocument.background`, `updateImageBackground`, and `imageBackgroundNames`. Saved
  documents without a background load unchanged; TypeScript code that builds an `ImageDocument`
  literal must add `background: null`.
- Browser: `updateBackground` on the controller, and `renderBackgroundThumbnail`.
- New label keys for the tool. The tool buttons in the panel's tabs and the phone bar are now as
  wide as their labels need instead of equal widths, so six tools fit.

## 0.3.2 — 2026-12-08

- In the `panel` layout, Crop's rotate and flip buttons sit on a card in the panel, below the
  aspect ratios and crop fields, instead of floating over the image under the crop frame.
- The `cropActions` label named that floating toolbar. Nothing shows it now, but it is still
  accepted, so label sets written for earlier versions keep mounting.
- The image name and size in the top bar no longer run into Undo/Redo on a narrow editor: the
  name shortens first, and when the whole size no longer fits, both hide. Near 900px wide, the
  history and zoom controls move right rather than touch the file buttons.

## 0.3.1 — 2026-12-07

- Escape works inside dialogs that prevent its default before the editor sees it, as Radix
  does in the capture phase on `document`. It cancels drags, stops drawing, and leaves text
  editing and field drafts again, so `onEscapeKeyDown={event => event.preventDefault()}`
  keeps a Radix dialog open without disabling the editor's Escape. The browser package's
  annotation pointer binding cancels on such an Escape too.

## 0.3.0 — 2026-12-07

A Close button for editors in a dialog, so a host can open the full editor, with every tool,
over the page. Existing integrations keep working unchanged.

- `onClose` mount option: a Close button at the start of the top bar, in place of Open, that
  calls the host's function. With it, dropped and pasted files are not opened; the host loads
  the image. It works with and without `cropOnly`.
- New label key `close`.

## 0.2.0 — 2026-12-07

Options for embedding the editor as a crop dialog. Existing integrations keep working unchanged.

- `cropPresets` mount option: the host's own aspect-ratio choices, each `{ label, ratio }` with
  `ratio` `'free'`, `'original'`, or a width ÷ height. Each image opens on the first; a numeric
  first ratio becomes the image's starting crop, which Revert returns to.
- `cropOnly` mount option: only Crop, with rotate, flip, Revert, Undo/Redo, and Done, in one
  layout at every width with a 360px minimum height. No tool rail, Open, Compare, zoom, or
  opening of dropped and pasted files.
- `labels` mount option: replaces any visible text, accessible name, tooltip, value description,
  or status message by key, including Done's. Labels are text, never markup; unknown keys throw.
- The crop frame takes keyboard focus: arrow keys move it, Shift with arrow keys resizes it
  (keeping a preset's ratio), and Escape restores it. Touch screens get larger crop handle targets.
- New public types `ImageEditorCropPreset` and `ImageEditorLabels`.

## 0.1.1 — 2026-12-07

- Renamed the Annotate freehand tool from Sharpie to Marker.
- Package descriptions now write the onwrite name in lowercase.

## 0.1.0 — 2026-12-07

- Framework-independent core, Canvas browser adapter, and embeddable Shadow DOM UI.
- Immutable image documents, affine geometry, coordinate conversion, and bounded undo/redo.
- Crop over the whole image, applied on release, with aspect-ratio presets and Center crop to bring it into view, plus quarter-turn
  rotation, displayed-axis flips, and auto-applying output resizing with aspect locking, live scale badge, and top-bar Natural size reset.
- Exposure, brightness, contrast, and saturation adjustments with source-quality PNG export.
- Eight filter looks (Vivid, Warm, Cool, Fade, Film, Mono, Noir, Dramatic) with adjustable
  strength and live thumbnails, applied before the adjustments.
- Freehand Sharpie drawing (`PathAnnotation`, default Annotate tool) with smoothed strokes, round caps/joins, and live circular brush cursor.
- Repeated rectangle and line drawing, selection, movement, corner/endpoint editing, and removal.
- Direct text editing on the image, single-line text sizing, and paint controls.
- Circular line-color ring, compact line-width selector, color picker with opacity and palette swatches, and pre-draw/persistent style choices.
- Two desktop layouts, chosen with the `layout` mount option: `panel` (default), with tools
  and controls in one panel beside the image, and `stage`, with tools on the left and
  controls in a strip under the image.
- Hold-to-compare original preview, preview zoom, Space/middle-mouse/wheel panning, full-bleed dimmed overflow preview, responsive controls, and an undoable Revert action.
- Background rendering with bounded preview work and CPU fallbacks for unavailable acceleration.
- Clean package builds and isolated archive installation/production checks.
- MIT licensing, including the full project license in all SDK archives.

The complete editor is `@onwrite/quadro`, with `@onwrite/quadro-core` and
`@onwrite/quadro-browser` available for lower-level use. Onwrite is the organization
behind Quadro.
