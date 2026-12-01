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
   kept on release, Enter, blur, switching tools, or Done.
5. **Calm and precise.** A small set of values, repeated everywhere. Edges align
   across regions. Each state has one appearance. Motion is short and only
   confirms what changed.
6. **Room to grow.** Layouts must accept more tools, such as filters or stickers,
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

| Value | Color | Use |
| --- | --- | --- |
| `--bg` | `#202222` | Editor background |
| `--raised` | `#292d2d` | Fields, selects, color buttons |
| `--overlay` | `#2e3131` | Popovers, menus, floating buttons |
| `--hover` | `#303333` | Hover fill |
| `--selected` | `#3a3e3e` | Pressed and selected fill |
| `--line-faint` | `#2e3232` | Layout dividers |
| `--line` | `#383c3c` | Control borders |
| `--line-strong` | `#484e4e` | Field and menu borders |
| `--line-selected` | `#5f6565` | Selected control border, field hover |
| `--text-strong` | `#f2f4f3` | Titles, selected and hovered text |
| `--text` | `#dde1e0` | Body text and values |
| `--text-muted` | `#a9b0af` | Labels |
| `--text-faint` | `#8d9393` | Hints and metadata |
| `--accent` | `#ffdf49` | Done and the focus ring only |
| `--on` | `#7ccfb7` | "On" state: armed drawing tools, checked boxes |
| `--danger` | `#f3a293` | Errors and destructive hover |

Selection overlays on the canvas use `#345ee8`, with a white halo, for selection
only. The crop shade is a neutral dark, so the photo's colors read accurately.

- Add a color only when it has a role that none of these covers.
- Text must reach 4.5:1 against its background. On `--bg`, the text tones measure
  14.5, 12.1, 7.2, and 5.1 to 1; `--text-faint` is the floor for readable text.
- Disabled controls use 0.38 opacity and keep their layout.

### Type

| Value | Size | Use |
| --- | --- | --- |
| `--fs-xs` | 11px | Labels, hints, tool button labels |
| `--fs-sm` | 12px | Values, menu items, metadata |
| `--fs-md` | 13px | Body text and controls |
| `--fs-lg` | 15px | Panel titles and Done |
| `--fs-xl` | 19px | Empty-state title |

Use weights 400, 500 (labels, tabs), and 600 (titles, Done). Numbers that change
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
icons; the tablet and phone tool bars use 24px and 22px. Add icons through
[`icons.ts`](../packages/ui/src/icons.ts) and record their license in the third-party
notices.

### Motion

Hover, pressed, and focus changes transition color only, for 120ms. Never
animate layout or opacity in response to state, and turn transitions off when the
user prefers reduced motion. Future motion, such as switching panels, should be
under 200ms, interruptible, and never delay input.

## Layout

The editor responds to its container's width, not the page's:

- **900px and wider:** a 64px top bar holds file actions, undo and zoom, and
  Done. Tool buttons sit in a row above the image, right-aligned beside the
  options panel, whose title shares that row. The options panel is 280 to 320px
  wide. Dividers run continuously between the bar, the tool row, and the panel.
  The image area's 24px margins line up with the top-bar controls.
- **561 to 899px:** tool buttons form a column left of the image; options sit
  below it.
- **560px and narrower:** tool buttons form a bar at the bottom; options sit
  between it and the image. The top bar keeps every action within reach.

The desktop tool row fits about 8 labeled tools at 900px and about 12 at 1280px.
The phone bar fits 4 and the tablet column about 6; adding tools there needs a
scrolling or "More" pattern, decided before the fifth tool ships.

## Interaction patterns

- **Selection.** The outline sits 4 CSS pixels outside a shape's painted stroke,
  so stroke edits stay visible. Rectangle handles sit on the outline corners;
  line handles on the endpoints. A delete button floats beside the selection.
- **Escape.** Cancels the current gesture, typing on the image, or an armed
  drawing tool. The "Esc to cancel" hint appears only while Escape does something.
- **Hints.** One short hint at a time, describing the next useful action.
- **Disabled versus hidden.** Disable a control that will become available in this
  context; hide one that does not apply to it.
- **Feedback.** Status messages go to a live region; errors are also shown.

## Adding a tool

- [ ] One button in the tool row: a Tabler icon and a one-word label.
- [ ] A panel with a short title, built from existing controls: sliders, fields,
      pill buttons, tiles, and the color picker.
- [ ] Every change is one undo step; Escape cancels gestures in progress.
- [ ] Works on the image where possible, with the panel refining it.
- [ ] Keyboard operable, with accessible names and announced state.
- [ ] Uses the values above; no new raw colors, sizes, or radii.
- [ ] Checked at 320px, a tablet width, and desktop, with before and after
      screenshots of each.
- [ ] Covered by tests for its document operations and interactions.
