# Quadro design principles

This document guides changes to the editor interface in `@onwrite/quadro`. Use it
when adding a tool, a control, or a layout, and when reviewing one. It describes
the design as it is today and the rules that keep it coherent as it grows.

Quadro aims for the finish of the best commercial image editors, Pintura among
them, while staying open source and distinct. Treat them as a quality benchmark,
not a template: match their care for detail, but make layout, interaction, and
visual decisions from the principles below. Do not copy another product's
layout, visual style, or assets.

## Principles

1. **The photo is the interface.** The editor chrome recedes so the image carries
   the color. Interface color is reserved for meaning: the primary action, an
   "on" state, a selection, or an error. Nothing is colored for decoration.
2. **Edit on the image.** Prefer direct manipulation on the canvas (handles, the
   crop frame, typing on the image) over fields in a panel. Panels refine what
   happens on the image; they do not replace it. Selection feedback never covers
   what it selects.
3. **Every action works from the keyboard and with a screen reader.** Escape
   cancels the current gesture or mode. Focus is always visible. Controls have
   accessible names, and on-canvas state is announced. Keyboard and assistive
   technology support is a defining Quadro quality, not a follow-up.
4. **Nothing is lost.** The original image is never modified. Every change is one
   undo step, including Revert. Tools have no Apply or Cancel buttons: edits are
   kept on release, Enter, blur, switching tools, or Done. A crop applies as its frame
   is released; the view moves only when asked, with Center crop or Enter.
5. **Calm and precise.** A small set of values, repeated everywhere. Edges align
   across regions. Each state has one appearance. Motion is short and only
   confirms what changed.
6. **Room to grow.** Layouts must accept more tools, such as stickers or frames,
   without redesign. A new tool reuses existing patterns before introducing new
   ones.
7. **Open by default.** The editor isolates its styles, keeps a small and
   predictable API, and stores edits as a readable, serializable document.
   Customization is added deliberately and documented, never leaked by accident.

## Visual language

All values below are declared once on `.workbench` in
[`packages/ui/src/style.ts`](../packages/ui/src/style.ts). Rules use these values
rather than raw colors or sizes. They are internal: host pages cannot override
them, and they are not part of the public API until intentionally documented.

### Color roles

Quadro's palette is **Iris**: one violet brand color on cool, neutral greys. The
violet does every "active" job, so the interface has a single highlight color:
Done, the keyboard focus ring, armed tools and checked boxes, and selections on the
canvas.

| Value | Color | Use |
| --- | --- | --- |
| `--bg` | `#1e1e23` | Editor background |
| `--raised` | `#27272e` | Fields, selects, color buttons |
| `--overlay` | `#2c2c34` | Popovers, menus, floating buttons |
| `--glass` | `#2c2c34` at 50%, 24px blur | Controls floating over the photo, such as the crop bar; solid `--overlay` without backdrop blur |
| `--hover` | `#373740` | Hover fill |
| `--selected` | `#3c3c47` | Pressed and selected fill |
| `--line` | `#36363f` | Control borders |
| `--line-strong` | `#47474f` | Field and menu borders |
| `--line-selected` | `#5e5d69` | Selected control border, field hover |
| `--text-strong` | `#f4f3f8` | Titles, selected and hovered text |
| `--text` | `#e0dee7` | Body text and values |
| `--text-muted` | `#adaab8` | Labels |
| `--text-faint` | `#918e9c` | Hints and metadata |
| `--accent` | `#8b7bff` | Done and the focus ring, with `--on-accent` (`#14102e`) text |
| `--on` | `#a99dff` | "On" state: armed drawing tools, checked boxes |
| `--selection` | `#8b7bff` | Selections on the canvas, with a white halo |
| `--danger` | `#f3a293` | Errors and destructive hover |

Slider tracks use `--slider-track` and `--slider-fill`, both neutral. The crop shade
is a neutral dark, so the photo's colors read accurately. Canvas overlays are drawn
as SVG attributes, which cannot read CSS values, so
[`selection.ts`](../packages/ui/src/selection.ts) and
[`crop.ts`](../packages/ui/src/crop.ts) repeat their colors; keep them in step.

- Add a color only when it has a role that none of these covers. The default
  annotation color is content, not interface, and stays independent of the palette.
- Text must reach 4.5:1 against its background. On `--bg`, the text tones measure
  15.0, 12.5, 7.3, and 5.2 to 1. `--text-faint` is the floor for readable text and
  is used only on `--bg` and `--raised`.
- Text on the accent measures at least 4.5:1 in every state, and the focus ring at
  least 3:1 against the surfaces it sits on.
- Disabled controls use 0.38 opacity and keep their layout.

### Type

| Value | Size | Use |
| --- | --- | --- |
| `--fs-xs` | 11px | Labels, hints, tool button labels |
| `--fs-sm` | 12px | Values, menu items, metadata |
| `--fs-md` | 13px | Body text and controls |
| `--fs-lg` | 15px | Done |
| `--fs-xl` | 19px | Empty-state title |

Use weights 400, 500 (labels, tabs, the empty-state title), and 600 (Done). Numbers that change
use tabular numerals. The font is the platform's system interface font.

### Space, size, and shape

- Spacing follows a 4px grid: 4, 8, 12, 16, 20, 24.
- Control heights: 32px compact, 36px default, 40px for top-bar controls.
- Corner radii: `--r-sm` (6px) for fields and small buttons, `--r-md` (10px) for
  buttons, tiles, and menus, `--r-lg` (14px) for the editor and popovers, and a full
  pill for segmented controls, Done, and pill buttons.
- Tap targets are at least 24 by 24px. On phones, top-bar controls extend their
  tap areas to 44px tall without taking more width.
- Popovers and menus use `--shadow-pop`; small floating buttons use `--shadow-sm`.

### Icons

Icons come from Tabler Icons (outline) with a 1.75 stroke. Buttons use 20px
icons; the tool bars use 24px, the grid Tabler draws on, so straight lines
land on whole pixels and stay sharp. Add icons through
[`icons.ts`](../packages/ui/src/icons.ts) and record their license in the third-party
notices.

### Motion

Hover, pressed, and focus changes transition color only, for 120ms; the crop
frame's thirds grid fades in and out the same way while the frame is dragged. Never
animate layout in response to state, and turn transitions off when the user prefers
reduced motion. Center crop moves the view to
center an applied crop in 180ms, easing out; new input or a layout change ends it at once,
and reduced motion skips it. Future motion, such as switching panels, should be
under 200ms, interruptible, and never delay input.

## Layout

The editor responds to its container's width, not the page's:

- **900px and wider, `panel` layout (default):** the image sits on the left. At the right
  edge, under Done, the tools stack in a labelled 76px column; between the two,
  the active tool's controls show on 300px cards, every control at once, so nothing hides
  behind a hover and the panel scrolls if needed. Crop's rotate and flip ride with
  the crop frame in a small frosted bar: centered under it, above it when there is no
  room below, or inside its bottom edge. A 64px top bar holds file actions, undo and
  zoom centered over the image, and Done ending at the tools' right edge. The Open
  button's left edge lines up with the image's.
- **900px and wider, `stage` layout:** hosts can choose this instead of the panel. Tool
  buttons stack in a labelled 76px column left of the image, and the active tool's
  controls sit in a 96px strip under it, the same height for every tool, so the image
  keeps one size; tall controls scroll inside the strip. Finetune shows the chosen
  adjustment's named slider, value and reset above the adjustment chips; Annotate puts
  the drawing tools beside the selected object's style; Crop puts rotate, flip, and
  aspect-ratio presets in the strip below the image without numeric coordinate fields.
- **561 to 899px:** tool buttons form a column left of the image; options sit
  below it. Filters puts its strength slider beside a scrolling strip of looks; Background
  puts its three sliders in a row above a strip of backgrounds.
- **560px and narrower:** tool buttons form a bar at the bottom; options sit
  between it and the image. The top bar keeps every action within reach. Filters
  stacks its strength slider above the strip of looks.

**Continuity.** Regions are separated by surface and spacing, not divider lines.
On desktop, the tools and their controls sit together in one panel beside the image, under
Done; undo and zoom center on the image's vertical axis. Fields on cards use the editor
background, so they read as set into them. Controls floating over the photo are frosted glass,
so the photo's colors show through while the blur keeps them legible.

The desktop tool rail fits about 8 labeled tools at typical desktop heights and 6
at the editor's 620px minimum height.
The tablet column fits about 6. Tools stack in a column wherever there is height for one: as a
row of tabs over the desktop panel, six labels had under 4px of room on each side. Only the
phone bar is a row. It fits the six current tools by giving each button its label's width plus
a share of the spare room; at 320px each button stays at least a 44px touch target. A seventh
tool there needs a scrolling or "More" pattern, decided before it ships.

## Interaction patterns

- **Selection.** The outline sits 4 CSS pixels outside a shape's painted stroke,
  so stroke edits stay visible. Rectangle handles sit on the outline corners;
  line handles on the endpoints. A delete button floats beside the selection.
- **Escape.** Cancels the current gesture, typing on the image, or an armed
  drawing tool, and discards an unsent field value. The "Esc to cancel"
  hint appears only while Escape does something.
- **Visible controls.** On desktop every control of the active tool is on view, so
  nothing hides behind a hover. Controls that float over the photo, like the crop bar,
  attach to what they act on and step aside while it is dragged.
- **Hints.** One short hint at a time, describing the next useful action. On desktop,
  the status bar keeps the Escape hint.
- **Disabled versus hidden.** Disable a control that will become available in this
  context; hide one that does not apply to it.
- **Feedback.** Status messages go to a live region; errors are also shown.

## Adding a tool

- [ ] One button in the tool row: a Tabler icon and a one-word label.
- [ ] Options built from existing controls: sliders, fields, pill buttons, tiles,
      and the color picker. On desktop they sit on cards in the panel; narrower
      layouts show them below the image.
- [ ] Every change is one undo step; Escape cancels gestures in progress.
- [ ] Works on the image where possible, with its options refining it.
- [ ] Keyboard operable, with accessible names and announced state.
- [ ] Uses the values above; no new raw colors, sizes, or radii.
- [ ] Its controls and state live in their own module, connected in `editor.ts`; see the
      [source layout](../packages/ui/README.md#source-layout).
- [ ] Checked at 320px, a tablet width, and desktop, with before and after
      screenshots of each.
- [ ] Covered by tests for its document operations and interactions.
