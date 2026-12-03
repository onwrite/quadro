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
| `--glass` | `#2c2c34` at 50%, 24px blur | Slide-outs over the photo; solid `--overlay` without backdrop blur |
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
icons; the rails and tool bars use 24px, the grid Tabler draws on, so straight lines
land on whole pixels and stay sharp. Finetune's adjustment icons and the crop area, Style, Size, Natural size, and Strength
items appear only in the desktop rails; narrower layouts keep text tabs, inline fields, and
menus. Add icons through
[`icons.ts`](../packages/ui/src/icons.ts) and record their license in the third-party
notices.

### Motion

Hover, pressed, and focus changes transition color only, for 120ms; the crop
frame's thirds grid fades in and out the same way while the frame is dragged. Never
animate layout in response to state, and turn transitions off when the user prefers
reduced motion. The one fade is a slide-out, such as Finetune's sliders, Crop's
area fields, and Annotate's style card: it fades in and slides 16px toward the image in 150ms, and waits 200ms
before leaving so a pointer can cross from the rail. Center crop moves the view to
center an applied crop in 180ms, easing out; new input or a layout change ends it at once,
and reduced motion skips it. Future motion, such as switching panels, should be
under 200ms, interruptible, and never delay input.

## Layout

The editor responds to its container's width, not the page's:

- **900px and wider:** tool buttons stack in an 80px rail on the left, centered
  vertically, and the image sits in the middle. Every tool's options mirror that
  rail on the right with 80px icon items, so the image keeps one size across tools.
  Items are 64px tall; Crop's are 72px with two-line captions. Groups sit 16px
  apart: rotate, flip, and crop area in Crop; the drawing tools and Text, then
  Style, in Annotate; Size, then Natural size, in Resize; Strength, then the looks,
  in Filters. Strength's item shows its percentage in place of an icon, and the looks
  are 80px thumbnail items that scroll when they do not fit. Each slide-out sits level
  with its item, 12px from it, over the image's edge. A 64px top bar holds
  file actions, undo and zoom centered over the image, and Done ending at the right
  edge of the options. The Open button's left edge lines up with the tool tabs, and
  Done's right edge with the option items.
- **561 to 899px:** tool buttons form a column left of the image; options sit
  below it. Filters puts its strength slider beside a scrolling strip of looks.
- **560px and narrower:** tool buttons form a bar at the bottom; options sit
  between it and the image. The top bar keeps every action within reach. Filters
  stacks its strength slider above the strip of looks.

**Continuity.** Regions are separated by surface and spacing, not divider lines.
Tools sit on the left and their options on the right, balancing the image between
them; undo and zoom center on the image's vertical axis. Inside slide-outs, fields
use the editor background, so they read as set into them. Slide-outs are frosted glass, so the photo's colors show through
while the blur keeps their text and sliders legible.

The desktop tool rail fits about 8 labeled tools at typical desktop heights and 6
at the editor's 620px minimum height.
The tablet column fits about 6. The phone bar fits the five current tools by sharing
its width equally, up to 76px per button with 6px gaps; at 320px each button stays
wider than a 44px touch target. A sixth tool there needs a scrolling or "More" pattern,
decided before it ships.

## Interaction patterns

- **Selection.** The outline sits 4 CSS pixels outside a shape's painted stroke,
  so stroke edits stay visible. Rectangle handles sit on the outline corners;
  line handles on the endpoints. A delete button floats beside the selection.
- **Escape.** Cancels the current gesture, typing on the image, or an armed
  drawing tool, and returns from an opened slide-out to its item, discarding an
  unsent field value. The "Esc to cancel"
  hint appears only while Escape does something.
- **Slide-outs.** Hovering or keyboard focus previews a rail item's control; a click,
  tap, or Enter keeps it open until the pointer or focus moves elsewhere. It also
  stays while in use: while its slider is dragged, one of its fields has focus, or
  its color picker is open. A dot on the item marks a value away from neutral, so
  nothing hides a change. Nothing stays open over the image unasked, so a slide-out
  never hides the object being edited.
- **Hints.** One short hint at a time, describing the next useful action. The
  desktop rails show item names instead of panel hints; the status bar keeps the
  Escape hint.
- **Disabled versus hidden.** Disable a control that will become available in this
  context; hide one that does not apply to it.
- **Feedback.** Status messages go to a live region; errors are also shown.

## Adding a tool

- [ ] One button in the tool row: a Tabler icon and a one-word label.
- [ ] Options built from existing controls: sliders, fields, pill buttons, tiles,
      and the color picker. On desktop they become rail items that act directly
      or open a slide-out; narrower layouts show them in the panel below the image.
- [ ] Every change is one undo step; Escape cancels gestures in progress.
- [ ] Works on the image where possible, with its options refining it.
- [ ] Keyboard operable, with accessible names and announced state.
- [ ] Uses the values above; no new raw colors, sizes, or radii.
- [ ] Checked at 320px, a tablet width, and desktop, with before and after
      screenshots of each.
- [ ] Covered by tests for its document operations and interactions.
