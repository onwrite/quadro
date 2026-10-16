# Editor UI design QA

Date: 2026-10-15

**final result: passed**

Latest pass: the direct-editing workflow follow-up supersedes earlier adjustment
action rows and their screenshots in this report.

## Reference and intent

The two user-supplied screenshots are the visual references:

- Primary, charcoal frame and yellow Done: `/var/folders/zg/1sfdfbqd30vg2315q_zj5rf40000gn/T/codex-clipboard-832f8c0b-323e-4cab-9aec-3f5fbcb588fb.png` (2290 × 1400).
- Secondary, dark frame and orange Done: `/var/folders/zg/1sfdfbqd30vg2315q_zj5rf40000gn/T/codex-clipboard-faa4ca9a-ffcf-41a9-a5d9-8d12b6a456bd.png` (3024 × 1710).

Implemented the shared image-first layout using the first reference's charcoal and
yellow palette. The rail contains the four implemented tool groups: Crop, Finetune,
Annotate, and Resize. The three existing adjustments remain brightness, contrast,
and saturation. A different, original harbor photograph fills the preview.

## Environment and evidence

Preview: http://127.0.0.1:5173/ in the Codex in-app browser, DPR 1.

Desktop comparison: 1440 × 880, image loaded, Fit, Finetune selected, neutral idle
Brightness. Both source and implementation were inspected in combined images at a
common width, followed by focused header and adjustment-control comparisons.

Evidence directory:
`/Users/rogix/.codex/visualizations/2026/10/14/01a13cb4-45c3-73a0-bf49-4c6121decdc5/image-editor-ui/`

| Evidence | File in evidence directory |
| --- | --- |
| Final desktop | `image-editor-redesign-desktop-final.jpg` |
| Source and implementation together | `design-comparison-final.jpg` |
| Focused header comparison | `design-header-comparison.jpg` |
| Focused adjustment comparison | `design-finetune-comparison.jpg` |
| Mobile idle, 390 × 844 | `image-editor-redesign-mobile-final.jpg` |
| Compact tablet crop draft, 590 × 844 | `image-editor-redesign-tablet-crop.jpg` |
| Narrow resize, 320 × 720 | `image-editor-redesign-narrow-resize.jpg` |
| Narrow annotation selection, 320 × 720 | `image-editor-redesign-narrow-annotate.jpg` |
| Narrow live brightness, 320 × 720 | `image-editor-redesign-narrow-adjustment.jpg` |

The tablet capture predates the zoom-limit correction; its layout is current, while
the final mobile capture includes the corrected disabled Zoom out state. Temporary
viewport overrides were reset, the sample was restored, and the live preview remains open.

## Comparison passes and fixes

1. The first desktop pass reserved too much vertical space for controls, making the
   image noticeably smaller than the reference. Reduced the desktop dock to 108px
   and the Fit inset to 16px. The final photograph occupies approximately the same
   proportion of the desktop frame as the reference.
2. Layout review found that the horizontal crop fields and actions needed more
   width than compact tablet embeds provide. Stacked them below 800px and reserved
   152px for that dock. Verified the active crop at 590px. Added compact toolbar
   sizing below 360px; the 320px page has no horizontal overflow.
3. Interaction review found that Zoom out could increase scale when Fit was below
   the lowest fixed preset. It now disables at that boundary and only steps in the
   requested direction. Added a focused regression test across all three engines.
4. Accessibility review found that the visible Done text was absent from its
   accessible name. Changed the name to “Done, export PNG” and reran real download
   integration tests. Flip icons were also aligned with the displayed flip axes.

## Required visual surfaces

| Surface | Result |
| --- | --- |
| Fonts and typography | Native system sans-serif, restrained 13–15px primary controls, lighter secondary text. Source font is unidentified; proportions and hierarchy follow the reference. No clipped primary labels at tested widths. |
| Spacing and layout | Centered history/zoom, left rail, broad flat stage, and centered bottom controls. Desktop photo proportions match the reference closely. Mobile places the rail below the tool controls. Fields and actions remain reachable at 320px. |
| Colors and tokens | Charcoal stage `#202222`, subdued borders, selected gray tool surfaces, yellow `#ffdf49` primary action, and yellow keyboard focus rings. Disabled controls are visibly subdued. |
| Image quality | Original 1642 × 958 JPEG, full composition preserved, coherent dusk reflections and boat details. No text, watermark, or interface baked into the image. Preview preserves its aspect ratio. |
| Copy and content | Concise labels for existing features. Done retains PNG export behavior; Select crop explicitly begins the crop draft. Relative adjustment values show 0 unchanged, with percentage values available to assistive technology. |

All icons are selected official Tabler outline SVGs with consistent strokes and
alignment. Their MIT notice ships with the UI package. No icon runtime or external
font dependency was added. The photo's exact prompt and provenance are recorded in
`examples/vanilla/src/assets/README.md`.

## Interaction and accessibility checks

- Exercised all four tool groups at desktop and narrow widths, including an active
  crop, annotation creation and selection, output-size fields, and live adjustments.
- Verified Apply and Cancel, native keyboard adjustment, visible focus, undo,
  competing-tool disabling, zoom limits, and restoration to an idle state.
- Controls use native buttons, inputs, and selects with accessible labels; selected
  tools use `aria-pressed`, hidden panels leave the accessibility tree, and errors
  retain the live status region. Existing Escape isolation remains covered.
- No motion was introduced. Mobile checks use viewport simulation; physical touch
  device testing remains outside this pass.
- Browser console error log was empty after the final preview checks.

## Automated validation

`pnpm check` passed: production builds, workspace TypeScript checks, and 495 test
executions (core 116, browser SDK 297, UI 60, demo 22). Browser SDK and UI tests run
in Chromium, Firefox, and WebKit. After the final accessible-name correction, rebuilt
the UI and demo, checked demo TypeScript, and reran all 22 native download/editing
integration tests successfully. `git diff --check` is clean.

The production demo build reports a 662KB JavaScript chunk because its 435KB JPEG is
inlined. This is confined to the private demo; the SDK contains no photograph. The
inline sample allows its Blob load to enter the editor's request ordering immediately,
so a delayed sample fetch cannot replace a file the user has just opened.

## Accepted differences

The four implemented tools and three implemented adjustments create a shorter rail
and tab row than the references. The original photograph and system font are deliberate
adaptations. The range control uses a native thumb over a dotted track instead of the
reference's custom graduated ruler. These preserve the requested direction and current
editing behavior. No unresolved P0, P1, or P2 issues remain from this pass.

## Adjustment alignment follow-up

Source: `/var/folders/zg/1sfdfbqd30vg2315q_zj5rf40000gn/T/codex-clipboard-dd0d418b-8bca-4f1d-88cb-6446c6e72e84.png`
(1440 × 224). The 960px range track corresponds to 480 CSS pixels, so the source is
treated as 2× density and normalized to 720 × 112 without changing its aspect ratio.

**Findings and comparison history**

- [P2, resolved] Apply/Cancel/Reset floated to the right of the slider. The reported
  source and reproduced desktop state both showed independent absolute positioning.
  Replaced it with a centered row in the slider's normal flow; all three buttons now
  share a 32px height, 12px text, and consistent padding and gaps. The desktop dock
  is now 144px, keeping space for that row before editing starts.
- [P2, resolved] The selected adjustment name became faint during editing because
  its disabled opacity matched unavailable alternatives. The selected pill now keeps
  full opacity, retaining clear context for the live slider.

Reproduced the reported Brightness -5 state before and after the fix at 1440 × 880,
DPR 1. Inspected the combined source/before/after control capture and the full-view
comparison. Post-fix measurement puts the action-row and slider centers within
0.01 CSS pixels, with identical button top coordinates and heights.

Evidence in the directory listed above:

| Evidence | Filename |
| --- | --- |
| Reported source, before, and after together | `adjustment-alignment-comparison.jpg` |
| Full-view before/after | `adjustment-full-view-comparison.jpg` |
| Revised desktop, active Brightness -5 | `adjustment-alignment-after.jpg` |
| Focused revised control group | `adjustment-controls-polished.jpg` |
| Revised mobile, active Brightness -5, 390 × 844 | `adjustment-alignment-mobile.jpg` |

**Required fidelity surfaces**

- Typography: equal action text sizes and heights; active adjustment remains readable.
- Spacing/layout: centered slider, value, actions, and tabs; button gaps are consistent.
  Space remains reserved while idle, preventing layout jumps. At 390px the stage's
  coordinates and dimensions were identical before and after Cancel. At 320px the
  action group stays inside the viewport with no horizontal page overflow.
- Colors/tokens: retained the charcoal palette, yellow focus rings, and subdued
  secondary actions. Only selected adjustment opacity changed.
- Image quality: the original photograph, aspect ratio, and rendering are unchanged;
  the taller desktop dock intentionally reserves room for the centered action row.
- Copy/content: Apply, Cancel, Reset, adjustment names, and accessible labels are unchanged.

**Validation and implementation checklist**

- [x] Build and TypeScript checks for the UI package.
- [x] Existing UI suite: 60 passing executions across Chromium, Firefox, and WebKit.
- [x] Native preview checks for Apply/Cancel/Reset and all three adjustment modes.
- [x] Desktop, 390px, and 320px alignment and layout checks.
- [x] Empty browser error log and clean `git diff --check`.
- [x] Reset the temporary viewport override and restore the preview's original +15 brightness.

No new dependencies or tests were needed for this CSS refinement. No actionable
P0/P1/P2 findings remain. Physical touch-device testing remains outside this pass.

Follow-up final result: passed.

## Direct-editing workflow follow-up

Source interaction reference:
`/var/folders/zg/1sfdfbqd30vg2315q_zj5rf40000gn/T/codex-clipboard-9527b488-2ec4-40a8-ac68-22e44f51152b.png`
(3024 × 1710). Normalized from 2× density to 1512 × 855, matching the desktop
implementation's CSS viewport and DPR 1. The reference establishes direct editing
and one Done action; the previously approved charcoal/yellow theme, original sample,
and existing four tool groups remain the visual direction.

The latest implementation replaces the action rows recorded in earlier passes.
Selecting an adjustment only selects its slider. A drag or held keyboard key previews
live and commits one undo step on release. Escape cancels the unfinished gesture.
Switching tools keeps pending valid edits. More contains the selected adjustment's
reset and the size tool's Restore natural size. Done resolves pending edits and exports.
Crop handles appear on entry; its frame commits automatically when leaving the tool,
using history, changing orientation, or exporting. Its surrounding pixels remain visible
until that boundary, allowing the frame to expand again before leaving Crop.

### Findings and comparison history

- [P1, resolved] Beginning a slider transaction briefly disabled the native range
  through a synchronous controller notification, interrupting capture in Chromium
  and WebKit. Marking UI ownership before beginning the transaction keeps it enabled.
  Native drag tests now verify a single undo step across all three engines.
- [P1, resolved] Firefox emits a final range input after pointerup; macOS WebKit may
  leave a dragged range unfocused. Cancellation now suppresses the native release
  event turn, and Escape routes to the editor owning the pointer. Native tests verify
  that a canceled held drag stays canceled after more movement and release.
- [P2, resolved] The first direct-crop desktop capture clipped a redundant instruction
  below its numeric fields. Removed that visible hint and moved the instruction into
  the live status region. The revised capture shows orientation and all four fields
  fitting inside the compact dock, without confirmation buttons.

### Evidence

Files in the evidence directory above:

| View | Filename |
| --- | --- |
| Source and revised Crop together | `direct-crop-comparison.jpg` |
| Previous confirmation row and revised Finetune together | `direct-finetune-comparison.jpg` |
| Crop, 1512 × 855, frame x=100/y=70/1400 × 800 | `direct-crop-desktop.jpg` |
| Finetune, 1512 × 855, neutral Brightness | `direct-finetune-desktop.jpg` |
| Mobile Crop, 320 × 720 | `direct-crop-mobile.jpg` |
| Mobile secondary reset menu, 320 × 720 | `direct-mobile-options.jpg` |

Inspected the full-view source/Crop comparison and focused before/after control
comparison together with their source images. The focused comparison uses the prior
pending Brightness -5 state and the new neutral idle state: the action row is removed
in every adjustment state, rather than merely hidden when idle.

### Required fidelity surfaces

- Fonts/typography: retained the native system font and existing primary hierarchy;
  primary tabs stay readable while editing. Secondary More text and menu entries fit
  without truncation, including at 320px.
- Spacing/layout: the desktop dock returns to 108px, making room for the image again.
  Slider, neutral value, and adjustment tabs share their center. Crop fields and
  orientation controls fit; the mobile rail and menu remain inside the viewport.
- Colors/tokens: retained the approved charcoal surfaces, gray selection pills,
  yellow Done, and keyboard focus indicators. Menu surfaces use the same palette.
- Image quality: unchanged local JPEG, full aspect ratio, no new image generation or
  processing effect. Crop shade leaves surrounding image content visible for editing.
- Copy/content: removed per-tool Apply/Cancel wording and Select crop. Reset is a
  secondary action. Updated both package guides to explain the actual commit boundaries.

### Validation and final checklist

- [x] Full `pnpm check`: builds, workspace TypeScript, core 116, browser SDK 297,
  UI 69, demo 22 executions passed; then a direct-from-Crop Done regression was added.
- [x] Final focused checks: UI TypeScript and 72 UI executions across Chromium,
  Firefox, and WebKit; all 22 demo editing/download integration tests passed.
  Current passing suite inventory totals 507 executions.
- [x] Direct-from-Crop export verifies 60 × 50 PNG dimensions and one-step undo/redo.
- [x] Native slider dragging, held-key grouping, Escape cancellation, tool-switch
  commits, invalid size text, ratio rounding, and secondary resets are covered.
- [x] Live browser: cropped to 1400 × 800 by switching tools, restored the full image
  with Undo, resized to 800 × 467 on blur, and reset brightness through More.
- [x] Reset closes its menu and returns keyboard focus to its summary.
- [x] Responsive checks at 320 × 720 show no horizontal page overflow.
- [x] Browser console errors: none. Final UI/demo production builds passed.
- [x] Temporary viewport override reset; local preview left open.

The source's arbitrary-angle rotation, additional tools, orange accent, and different
photograph are not part of this interaction change. Current quarter-turn geometry and
the approved theme remain. Physical touch-device testing remains a follow-up.
The demo-only inlined photograph still produces Vite's large-chunk advisory (~664KB);
the SDK packages contain no sample photo and have no new runtime dependencies.

Direct-editing final result: passed. No unresolved P0/P1/P2 findings remain.

## Pre-commit review — 2026-10-16

Reviewed the complete pending UI change, including gesture transaction ownership,
crop commits, resize validation and ratio retention, history, export, teardown,
asset provenance, and package boundaries. No blocking findings remained.

The final `pnpm check` passed production builds, all workspace TypeScript checks,
and 507 test executions: core 116, browser SDK 297, UI 72, and demo 22. The browser
SDK and UI suites ran in Chromium, Firefox, and WebKit. The demo-only large-chunk
advisory described above remains; no runtime dependencies were added.
