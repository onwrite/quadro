export const styles = `
:host { display: block; min-width: 0; height: 100%; container-type: inline-size; container-name: quadro-panel; }
/* Each desktop layout's rules query the container by its layout's name. */
:host([data-layout="stage"]) { container-name: quadro-stage; }
/* A crop-only editor has one layout of its own, so neither desktop layout's rules apply to it. */
:host([data-crop-only]) { container-name: quadro-crop; }
*, *::before, *::after { box-sizing: border-box; }
/* Design values are internal: declared on .workbench so host pages cannot restyle the editor through them. */
.workbench {
  /* Iris: one violet brand color for Done, focus, "on" states, and selections, on cool neutral greys. */
  --bg: #1e1e23; --raised: #27272e; --overlay: #2c2c34; --hover: #373740; --selected: #3c3c47; --selected-hover: #45454f;
  --line: #36363f; --line-strong: #47474f; --line-selected: #5e5d69;
  --text-strong: #f4f3f8; --text: #e0dee7; --text-muted: #adaab8; --text-faint: #918e9c;
  --accent: #8b7bff; --accent-hover: #9d8fff; --accent-pressed: #7f6ef5; --on-accent: #14102e;
  --on: #a99dff; --on-fill: #322c55; --on-text: #efecff; --selection: #8b7bff;
  --danger: #f3a293; --danger-fill: #4b3034; --danger-text: #ffa9ad;
  --slider-track: #3f3f49; --slider-fill: #a5a2b0;
  --r-sm: 6px; --r-md: 10px; --r-lg: 14px; --r-pill: 999px;
  --fs-xs: 11px; --fs-sm: 12px; --fs-md: 13px; --fs-lg: 15px; --fs-xl: 19px;
  --h-sm: 32px; --h-md: 36px; --h-lg: 40px;
  --icon-stroke: 1.75;
  --shadow-sm: 0 2px 8px #0005; --shadow-pop: 0 16px 40px #0007, 0 2px 8px #0004;
  /* Controls floating over the photo are frosted glass; without backdrop blur they stay solid. */
  --glass: var(--overlay); --glass-blur: none;
  --checker: repeating-conic-gradient(#75747d 0% 25%, #34343b 0% 50%) 0 0 / 8px 8px;
  all: initial; box-sizing: border-box; color-scheme: dark; position: relative; display: grid; grid-template-columns: 96px minmax(0, 1fr); grid-template-rows: 72px minmax(260px, 1fr) 120px 20px; width: 100%; height: 100%; min-height: 620px; background: var(--bg); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: var(--fs-md); line-height: 1.4; text-align: start; font-synthesis: none; -webkit-font-smoothing: antialiased;
}
@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .workbench { --glass: #2c2c3480; --glass-blur: blur(24px) saturate(1.6); }
}
button, input, select { font: inherit; color: inherit; }
button, select { -webkit-tap-highlight-color: transparent; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: transparent; border: 1px solid transparent; cursor: pointer; border-radius: var(--r-md); padding: 8px 12px; white-space: nowrap; }
svg { stroke-width: var(--icon-stroke); }
button svg, .open-button svg { width: 20px; height: 20px; flex: 0 0 auto; }
button:hover:enabled { background: var(--hover); color: var(--text-strong); }
button:disabled, select:disabled, input:disabled { opacity: .38; cursor: default; }
button, select, input, .open-button { transition: background-color .12s ease, border-color .12s ease, color .12s ease; }
button:active:enabled { background: var(--selected); }
input:hover:enabled:not(:focus), select:hover:enabled:not(:focus) { border-color: var(--line-selected); }
@media (prefers-reduced-motion: reduce) { .workbench, .workbench * { transition: none !important; } }
button:focus-visible, input:focus-visible, select:focus-visible, canvas:focus-visible, .open-button:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
input:focus-visible, select:focus-visible { outline-offset: 1px; }
[hidden] { display: none !important; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.overflow-preview { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; pointer-events: none; opacity: .28; }
.toolbar { position: relative; z-index: 2; grid-column: 1 / -1; display: grid; grid-template-columns: minmax(min-content, 1fr) auto minmax(min-content, 1fr); align-items: center; padding: 0 24px; gap: 16px; }
.file-tools { display: flex; align-items: center; min-width: 0; gap: 10px; }
.open-button { display: flex; align-items: center; justify-content: center; position: relative; width: var(--h-lg); height: var(--h-lg); border: 1px solid var(--line); border-radius: var(--r-pill); overflow: hidden; flex: 0 0 auto; cursor: pointer; }
.open-button:hover { background: var(--hover); color: var(--text-strong); }
.open-button input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.revert-button { flex: 0 0 auto; width: var(--h-lg); height: var(--h-lg); padding: 8px; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--selected); color: var(--text); }
.revert-button:hover:enabled { background: var(--selected-hover); }
.revert-button[data-unchanged] { opacity: .38; }
.close-button, .compare-button, .natural-size { flex: 0 0 auto; width: var(--h-lg); height: var(--h-lg); padding: 8px; border: 1px solid var(--line); border-radius: var(--r-pill); color: var(--text); }
.compare-button[data-comparing], .compare-button[data-comparing]:hover:enabled { background: var(--on-fill); border-color: var(--on); color: var(--on-text); }
/* The name and size take the room the top bar leaves and never spill into the history buttons:
   the name shortens first, and with no room left for the whole size, both hide. */
.image-info { container: image-info / inline-size; flex: 1 1 0; display: flex; align-items: baseline; min-width: 0; overflow: hidden; color: var(--text-faint); font-size: var(--fs-sm); white-space: nowrap; }
@container image-info (max-width: 120px) { .image-name, .image-dims { display: none; } }
.image-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.image-dims { flex: 0 0 auto; font-variant-numeric: tabular-nums; white-space: pre; }
.view-tools { display: flex; gap: 12px; align-items: center; }
.segmented { display: flex; height: var(--h-lg); border: 1px solid var(--line); border-radius: var(--r-pill); }
.segmented button { width: 44px; border-radius: 0; padding: 8px; }
.segmented > * + * { border-left: 1px solid var(--line); }
.segmented > :first-child { border-radius: var(--r-pill) 0 0 var(--r-pill); }
.segmented > :last-child { border-radius: 0 var(--r-pill) var(--r-pill) 0; }
.zoom-tools select { width: 68px; appearance: none; text-align: center; background: transparent; border: 0; border-left: 1px solid var(--line); cursor: pointer; padding: 0 4px; font-size: var(--fs-md); font-variant-numeric: tabular-nums; }
.zoom-tools select option { background: var(--raised); }
.done-button { justify-self: end; height: var(--h-lg); min-width: 80px; padding: 0 24px; background: var(--accent); color: var(--on-accent); border-radius: var(--r-pill); font-size: var(--fs-lg); font-weight: 600; }
.done-button:hover:enabled { background: var(--accent-hover); color: var(--on-accent); }
.done-button:active:enabled { background: var(--accent-pressed); }
.tool-rail { position: relative; z-index: 2; grid-column: 1; grid-row: 2 / 4; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 12px 8px 12px 12px; }
.tool-rail button { flex: 0 0 auto; width: 72px; height: 64px; flex-direction: column; gap: 6px; padding: 6px 4px; border: 0; border-radius: var(--r-lg); color: var(--text-muted); font-size: var(--fs-xs); }
.tool-rail svg { width: 24px; height: 24px; }
.tool-rail button[aria-pressed="true"] { background: var(--selected); color: var(--text-strong); }
.stage { grid-column: 2; grid-row: 2; position: relative; z-index: 1; min-width: 0; min-height: 0; overflow: hidden; margin: 0 20px 0 8px; }
.stage canvas, .selection-overlay, .crop-overlay { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stage canvas { cursor: crosshair; }
.stage[data-pan-ready] canvas, .stage[data-pan-ready] .selection-overlay { cursor: grab; }
.stage[data-panning] canvas, .stage[data-panning] .selection-overlay { cursor: grabbing; }
.inline-text-layer { position: absolute; inset: 0; pointer-events: none; }
.inline-text { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: auto; appearance: none; box-sizing: content-box; min-width: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: transparent; -webkit-text-fill-color: transparent; caret-color: white; font-family: sans-serif; font-weight: 400; letter-spacing: normal; text-align: left; }
.inline-text:focus-visible { outline: none; }
.inline-text::selection { background: color-mix(in srgb, var(--selection) 40%, transparent); color: transparent; }
.selection-delete { position: absolute; z-index: 1; width: var(--h-md); height: var(--h-md); padding: 8px; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--overlay); color: var(--text-strong); box-shadow: var(--shadow-sm); }
.selection-delete svg { width: 18px; height: 18px; }
/* Appears in an applied crop's frame while the view still frames the previous one. */
.crop-center { position: absolute; z-index: 1; width: 48px; height: 48px; padding: 0; translate: -50% -50%; border: 1px solid var(--line-strong); border-radius: 50%; background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); color: var(--text-strong); box-shadow: var(--shadow-sm); }
.crop-center svg { width: 24px; height: 24px; }
.crop-center:hover { background: var(--hover); }
.compare-badge, .resize-badge { position: absolute; top: 12px; left: 50%; z-index: 2; translate: -50% 0; padding: 4px 12px; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); color: var(--text-strong); font-size: var(--fs-xs); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; box-shadow: var(--shadow-sm); pointer-events: none; }
.drop-overlay { position: absolute; inset: 0; z-index: 3; display: flex; align-items: center; justify-content: center; border: 2px dashed var(--accent); border-radius: var(--r-md); background: color-mix(in srgb, var(--bg) 80%, transparent); color: var(--text-strong); font-size: var(--fs-lg); font-weight: 500; pointer-events: none; }
/* Rotate and flip ride with the crop frame on desktop; narrower layouts keep them in the panel. */
.selection-delete:hover:enabled { background: var(--danger-fill); color: var(--danger-text); }
.selection-overlay { overflow: hidden; pointer-events: none; touch-action: none; }
.selection-overlay[data-drawing-shape] { pointer-events: all; cursor: crosshair; }
.selection-overlay[data-drawing-shape="path"][data-brush-visible] { cursor: none; }
.stage[data-pan-ready] .selection-overlay[data-drawing-shape="path"][data-brush-visible] { cursor: grab; }
.stage[data-panning] .selection-overlay[data-drawing-shape="path"][data-brush-visible] { cursor: grabbing; }
.stage:is([data-pan-ready], [data-panning]) [data-brush-cursor] { display: none; }
/* Round only the crop shade: rounding the stage would clip clicks near its corners in Firefox. */
.crop-overlay { touch-action: none; border-radius: var(--r-md); overflow: hidden; }
[data-resize-corner], [data-line-endpoint] { cursor: crosshair; }
[data-crop-frame] { cursor: move; }
[data-crop-grid] { opacity: 0; transition: opacity .12s ease; }
.crop-overlay[data-dragging] [data-crop-grid] { opacity: 1; }
[data-crop-corner="nw"], [data-crop-corner="se"] { cursor: nwse-resize; }
[data-crop-corner="ne"], [data-crop-corner="sw"] { cursor: nesw-resize; }
[data-crop-edge="n"], [data-crop-edge="s"] { cursor: ns-resize; }
[data-crop-edge="e"], [data-crop-edge="w"] { cursor: ew-resize; }
.empty-preview { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--text-faint); pointer-events: none; text-align: center; padding: 0 24px; }
.empty-preview svg { width: 44px; height: 44px; stroke-width: 1.25; margin-bottom: 4px; }
.empty-preview strong { color: var(--text); font-size: var(--fs-xl); font-weight: 500; }
.empty-preview span { font-size: var(--fs-md); }
.tool-dock { position: relative; z-index: 2; grid-column: 2; grid-row: 3; display: grid; align-items: center; justify-items: center; min-width: 0; padding: 8px 24px 0 8px; }
.tool-dock > * { width: 100%; max-width: 860px; }
.finetune-panel { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.tune-controls { width: 100%; }
.adjustment-controls { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.adjustment-controls[data-selected="false"] { display: none; }
.adjustment-slider { display: grid; gap: 2px; width: min(480px, 88%); }
.adjustment-heading { grid-row: 1; display: flex; align-items: center; justify-content: space-between; min-height: 22px; }
.adjustment-label { display: block; color: var(--text); font-size: var(--fs-sm); font-weight: 500; }
.adjustment-readout { display: flex; align-items: center; gap: 4px; }
.adjustment-reset { display: inline-flex; width: 24px; height: 24px; padding: 4px; border-radius: var(--r-sm); color: var(--text-muted); }
.adjustment-reset svg { width: 15px; height: 15px; }
.adjustment-slider input { grid-row: 2; width: 100%; height: 24px; margin: 0; appearance: none; background: transparent; cursor: ew-resize; accent-color: var(--text-strong); }
.adjustment-slider input::-webkit-slider-runnable-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, var(--slider-fill) var(--range-fill), var(--slider-track) var(--range-fill)); }
.adjustment-slider input::-moz-range-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, var(--slider-fill) var(--range-fill), var(--slider-track) var(--range-fill)); }
/* Bipolar Finetune sliders fill from the 50% neutral center tick outward. */
.finetune-panel .adjustment-slider input::-webkit-slider-runnable-track { background: linear-gradient(to right, transparent calc(50% - 1px), var(--line-selected) calc(50% - 1px), var(--line-selected) calc(50% + 1px), transparent calc(50% + 1px)), linear-gradient(to right, var(--slider-track) var(--range-start, 50%), var(--slider-fill) var(--range-start, 50%), var(--slider-fill) var(--range-end, 50%), var(--slider-track) var(--range-end, 50%)); }
.finetune-panel .adjustment-slider input::-moz-range-track { background: linear-gradient(to right, transparent calc(50% - 1px), var(--line-selected) calc(50% - 1px), var(--line-selected) calc(50% + 1px), transparent calc(50% + 1px)), linear-gradient(to right, var(--slider-track) var(--range-start, 50%), var(--slider-fill) var(--range-start, 50%), var(--slider-fill) var(--range-end, 50%), var(--slider-track) var(--range-end, 50%)); }
.adjustment-slider input::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-slider input::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-value { font-size: var(--fs-sm); color: var(--text-muted); font-variant-numeric: tabular-nums; min-height: 18px; }
.tune-tabs { display: flex; justify-content: center; flex-wrap: nowrap; gap: 6px; max-width: 100%; }
.tune-tabs button { position: relative; height: var(--h-sm); padding: 0 14px; border-radius: var(--r-pill); font-size: var(--fs-sm); color: var(--text-muted); }
.tune-tabs button[aria-pressed="true"] { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.tune-tabs button[aria-pressed="true"]:disabled { opacity: 1; }
.tune-tabs button[data-changed]::after { content: ''; position: absolute; top: 5px; right: 6px; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
/* Filters: the strength slider beside a strip of looks, each with a thumbnail of the photo. */
.filter-panel { display: flex; align-items: center; justify-content: center; gap: 16px; min-width: 0; }
.strength-area { display: contents; }
.strength-card { flex: 0 0 196px; min-width: 0; }
.strength-card .adjustment-slider { width: 100%; }
.look-strip { display: flex; gap: 4px; min-width: 0; padding: 3px; overflow-x: auto; scrollbar-width: none; }
.look-strip::-webkit-scrollbar { display: none; }
.look-strip[data-fade-left] { -webkit-mask-image: linear-gradient(to right, transparent, #000 20px); mask-image: linear-gradient(to right, transparent, #000 20px); }
.look-strip[data-fade-right] { -webkit-mask-image: linear-gradient(to left, transparent, #000 20px); mask-image: linear-gradient(to left, transparent, #000 20px); }
.look-strip[data-fade-left][data-fade-right] { -webkit-mask-image: linear-gradient(to right, transparent, #000 20px, #000 calc(100% - 20px), transparent); mask-image: linear-gradient(to right, transparent, #000 20px, #000 calc(100% - 20px), transparent); }
.look-item { flex: 0 0 auto; flex-direction: column; gap: 4px; padding: 4px 4px 2px; border: 0; border-radius: var(--r-md); color: var(--text-muted); font-size: var(--fs-xs); }
.look-thumb { display: block; width: 64px; height: 44px; border-radius: var(--r-sm); background: var(--raised); }
.look-item[aria-pressed="true"] { color: var(--text-strong); }
.look-item[aria-pressed="true"] .look-thumb { outline: 2px solid var(--on); outline-offset: 1px; }
/* Background: three sliders side by side above a strip of backgrounds. */
.background-panel { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
.background-settings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; width: min(560px, 100%); }
.background-settings .adjustment-slider { width: 100%; gap: 0; }
.background-panel .look-strip { max-width: 100%; }
.no-background { border: 1px solid var(--line-strong); background: linear-gradient(to top right, transparent calc(50% - 1px), var(--text-faint) calc(50% - 1px), var(--text-faint) calc(50% + 1px), transparent calc(50% + 1px)), var(--raised); }
.geometry-tools { display: flex; justify-content: center; align-items: center; gap: 4px; }
.geometry-tools > button { min-height: var(--h-sm); padding: 6px 8px; }
.divider { width: 1px; height: 18px; background: var(--line); margin: 0 6px; }
.pill-button { height: var(--h-md); padding: 0 16px; border-color: var(--line-strong); border-radius: var(--r-pill); font-size: var(--fs-md); }
.pill-button[aria-pressed="true"] { background: var(--on-fill); border-color: var(--on); color: var(--on-text); }
.crop-panel { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.crop-controls { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px 16px; }
.crop-ratios { display: flex; align-items: center; justify-content: center; gap: 6px; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
.crop-ratios::-webkit-scrollbar { display: none; }
.crop-ratios button { height: 28px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--r-pill); font-size: var(--fs-xs); color: var(--text-muted); flex: 0 0 auto; }
.crop-ratios button[aria-pressed="true"] { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.crop-fields { display: none; gap: 8px; }
/* The crop frame takes focus while dragged, only to keep Escape and field commits in the editor. */
.crop-overlay:focus { outline: none; }
/* Focused from the keyboard, the frame itself shows the focus. */
.crop-overlay:focus-visible [data-crop-frame] { stroke: var(--accent); stroke-width: 2; }
.crop-fields label { display: grid; gap: 4px; color: var(--text-muted); font-size: var(--fs-xs); }
input[type="number"] { appearance: textfield; }
input[type="number"]::-webkit-inner-spin-button, input[type="number"]::-webkit-outer-spin-button { appearance: none; margin: 0; }
input[type="number"] { width: 72px; min-width: 0; height: var(--h-sm); padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); font-size: var(--fs-sm); color: var(--text); font-variant-numeric: tabular-nums; }
.annotation-panel { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; }
.add-tools { display: flex; justify-content: center; gap: 4px; order: 2; }
.add-tools button { height: var(--h-sm); padding: 0 12px; gap: 6px; border-color: transparent; border-radius: var(--r-pill); background: transparent; color: var(--text-muted); font-size: var(--fs-sm); font-weight: 500; }
.add-tools button svg { width: 16px; height: 16px; }
.add-tools button:hover:enabled { background: var(--hover); color: var(--text-strong); }
.add-tools button[aria-pressed="true"], .add-tools button[aria-pressed="true"]:hover:enabled { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.style-controls, .style-card, .size-area { display: contents; }
.annotation-controls { order: 1; display: flex; align-items: flex-end; justify-content: center; flex-wrap: wrap; gap: 8px 24px; width: auto; max-width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; }
.annotation-controls label { display: grid; gap: 6px; min-width: 0; font-size: var(--fs-xs); font-weight: 500; line-height: 1.2; letter-spacing: .01em; color: var(--text-muted); }
.annotation-controls input { width: 100%; min-width: 0; height: var(--h-sm); padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); color: var(--text); font-size: var(--fs-sm); font-weight: 400; }
.text-controls { display: grid; grid-template-columns: minmax(80px, 1fr) 64px auto; width: min(360px, 100%); }
.shape-controls .custom-width { order: 3; width: 96px; }
.fill-controls { display: contents; }
.annotation-controls .fill-toggle { display: flex; align-items: center; align-self: end; gap: 6px; height: 28px; white-space: nowrap; cursor: pointer; }
.fill-toggle input[type="checkbox"] { width: 14px; height: 14px; padding: 0; margin: 0; accent-color: var(--on); cursor: pointer; }
.width-control { justify-items: center; }
.control-label { white-space: nowrap; }
.select-pill { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 28px; padding: 0 10px 0 12px; border: 1px solid var(--line); border-radius: var(--r-pill); background: var(--raised); color: var(--text-strong); font-size: var(--fs-sm); font-weight: 500; line-height: 1; letter-spacing: 0; white-space: nowrap; transition: background-color .12s ease, border-color .12s ease; }
.select-pill:hover { background: var(--hover); border-color: var(--line-selected); }
.select-pill:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.select-pill:has(:disabled) { opacity: .38; pointer-events: none; }
.select-pill-chevron { flex: 0 0 auto; width: 10px; height: 6px; color: var(--text-muted); pointer-events: none; transition: color .12s ease; }
.select-pill:hover .select-pill-chevron { color: var(--text-strong); }
.select-pill select { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; appearance: none; cursor: pointer; }
.select-pill select:focus-visible { outline: none; }
.select-pill select option { background: var(--overlay); color: var(--text-strong); }
.color-control { display: grid; min-width: 0; gap: 6px; justify-items: center; }
.color-label { color: var(--text-muted); font-size: var(--fs-xs); font-weight: 500; line-height: 1.2; letter-spacing: .01em; white-space: nowrap; }
.color-trigger { width: 100%; height: var(--h-sm); padding: 0 12px 0 4px; gap: 8px; justify-content: flex-start; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--raised); color: var(--text); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
[data-color-picker="stroke"] .color-trigger, [data-color-picker="fill"] .color-trigger { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; background: transparent; justify-content: center; }
[data-color-picker="stroke"] .color-trigger:hover:enabled, [data-color-picker="fill"] .color-trigger:hover:enabled { background: transparent; }
[data-color-picker="stroke"] .color-trigger:hover:enabled .color-chip, [data-color-picker="fill"] .color-trigger:hover:enabled .color-chip { transform: scale(1.08); }
[data-color-picker="stroke"] .color-trigger [data-color-label], [data-color-picker="fill"] .color-trigger [data-color-label] { display: none; }
[data-color-picker="stroke"] .color-chip { flex: 0 0 24px; width: 24px; height: 24px; border: 0; border-radius: 50%; background: radial-gradient(circle, var(--bg) 0 43%, transparent 46%), linear-gradient(var(--picked-color), var(--picked-color)), var(--checker); box-shadow: 0 0 0 1px rgb(255 255 255 / 14%); transition: transform .12s ease; }
[data-color-picker="stroke"] .color-chip::before, [data-color-picker="stroke"] .color-chip::after { display: none; }
[data-color-picker="fill"] .color-chip { flex: 0 0 24px; width: 24px; height: 24px; border: 1.5px solid rgb(255 255 255 / 22%); transition: transform .12s ease; }
.color-chip, .transparent-swatch { background: var(--checker); }
.color-chip { position: relative; flex: 0 0 26px; width: 26px; height: 26px; border: 2px solid var(--text-strong); border-radius: 50%; overflow: hidden; }
.color-chip::after { content: ''; position: absolute; inset: 0; background: var(--picked-color); }
/* The solid color in one corner keeps a translucent choice from reading as transparent. */
.color-chip::before { content: ''; position: absolute; inset: 0; z-index: 1; background: var(--opaque-color, transparent); clip-path: polygon(0 0, 100% 0, 0 100%); }
.color-popover { position: fixed; inset: auto; margin: 0; width: min(304px, calc(100vw - 24px)); max-height: calc(100vh - 16px); padding: 0; overflow: auto; color: var(--text); color-scheme: dark; background: var(--overlay); border: 1px solid var(--line-strong); border-radius: var(--r-lg); box-shadow: var(--shadow-pop); font: inherit; }
.color-field { position: relative; height: 156px; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), var(--pure-hue, red); touch-action: none; cursor: crosshair; }
.color-field:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
.color-field .sr-only { width: 1px; height: 1px; }
.color-handle { position: absolute; width: 18px; height: 18px; border: 2px solid #fff; border-radius: 50%; box-shadow: var(--shadow-sm); transform: translate(-50%, -50%); pointer-events: none; }
.color-popover-body { display: grid; gap: 12px; padding: 16px; }
.color-popover .color-slider-label { display: grid; grid-template-columns: 1fr auto; gap: 4px; color: var(--text-muted); font-size: var(--fs-xs); }
.color-range { --thumb-color: var(--text-strong); }
.color-popover input.color-range { grid-column: 1 / -1; appearance: none; width: 100%; height: 24px; padding: 0; border: 0; background: transparent; cursor: ew-resize; touch-action: none; }
.color-range::-webkit-slider-runnable-track { height: 8px; border-radius: var(--r-pill); background: var(--track); }
.color-range::-moz-range-track { height: 8px; border-radius: var(--r-pill); background: var(--track); }
.color-range::-webkit-slider-thumb { appearance: none; width: 18px; height: 18px; margin-top: -5px; border: 2px solid white; border-radius: 50%; background: var(--thumb-color); box-shadow: var(--shadow-sm); }
.color-range::-moz-range-thumb { width: 14px; height: 14px; border: 2px solid white; border-radius: 50%; background: var(--thumb-color); box-shadow: var(--shadow-sm); }
.hue-range { --track: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.alpha-range { --track: linear-gradient(to right, transparent, var(--opaque-color)), repeating-conic-gradient(#e5e7e6 0% 25%, #9b9f9e 0% 50%) 0 0 / 8px 8px; }
.color-popover .color-hex-label { display: flex; align-items: center; gap: 12px; color: var(--text-muted); font-size: var(--fs-xs); }
.color-popover .color-hex-label input { width: 112px; height: var(--h-sm); margin-left: auto; padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); color: var(--text); font-size: var(--fs-sm); font-variant-numeric: tabular-nums; text-transform: uppercase; }
.palette-label { margin: 4px 0 -4px; color: var(--text-muted); font-size: var(--fs-xs); }
.color-palette { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 6px; }
.color-palette button { aspect-ratio: 1; min-width: 0; padding: 0; border: 1px solid #fff3; border-radius: var(--r-sm); background-color: var(--swatch); }
.color-palette button[aria-pressed="true"] { outline: 2px solid var(--text-strong); outline-offset: 2px; }
.color-palette button { transition: transform .12s ease; }
.color-palette button:hover:enabled { background-color: var(--swatch); transform: scale(1.08); }
.tool-hint, .annotation-hint { order: 3; margin: 0; text-align: center; color: var(--text-faint); font-size: var(--fs-xs); line-height: 1.5; }
.annotation-hint { color: var(--text-muted); }
.output-size fieldset { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 12px 16px; border: 0; padding: 0; margin: 0; min-width: 0; }
.size-fields { display: flex; align-items: center; justify-content: center; gap: 6px; }
.size-field { display: flex; align-items: center; gap: 8px; width: 124px; height: var(--h-lg); padding: 0 12px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-md); cursor: text; transition: border-color .12s ease; }
.size-field:hover:not(:focus-within) { border-color: var(--line-selected); }
.size-field:focus-within { border-color: var(--text-strong); outline: 2px solid var(--accent); outline-offset: 1px; }
.size-field input[type="number"] { flex: 1 1 0; width: 0; min-width: 0; height: 100%; padding: 0; border: 0; border-radius: 0; background: transparent; color: var(--text-strong); font-size: var(--fs-md); font-variant-numeric: tabular-nums; }
.size-field input[type="number"]:focus-visible { outline: none; }
.size-unit { flex: 0 0 auto; color: var(--text-faint); font-size: var(--fs-sm); font-weight: 500; pointer-events: none; user-select: none; }
.size-field:focus-within .size-unit { color: var(--text-muted); }
.aspect-lock { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 34px; height: 34px; border-radius: var(--r-md); color: var(--text-faint); cursor: pointer; transition: background-color .12s ease, color .12s ease; }
.aspect-lock:hover { background: var(--hover); color: var(--text-strong); }
.aspect-lock:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.aspect-lock input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
.aspect-lock .lock-closed, .aspect-lock .lock-open { display: inline-flex; align-items: center; justify-content: center; pointer-events: none; }
.aspect-lock .lock-open { display: none; }
.aspect-lock:has(:checked) { color: var(--text-strong); }
.aspect-lock:has(:not(:checked)) .lock-closed { display: none; }
.aspect-lock:has(:not(:checked)) .lock-open { display: inline-flex; }
.aspect-lock svg { width: 18px; height: 18px; }
.output-size fieldset:disabled .size-field, .output-size fieldset:disabled .aspect-lock { opacity: .38; pointer-events: none; }
.status-bar { position: relative; z-index: 2; grid-column: 2; grid-row: 4; display: flex; align-items: center; justify-content: flex-end; min-width: 0; padding: 0 24px 4px 12px; color: var(--text-faint); font-size: var(--fs-xs); }
.status-bar p { margin: 0 auto 0 0; }
.status-bar [data-kind="info"], .status-bar p:not([data-kind]) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.status-bar [data-kind="error"] { color: var(--danger); }
.keyboard-hint { display: none; }
@container (width > 560px) {
  .workbench:has(.inline-text-layer:not([hidden])) .keyboard-hint { display: inline; }
}
@container (min-width: 900px) {
  /* Escape only matters while a drawing tool is armed or text is typed on the image. */
  .workbench:has(.add-tools [aria-pressed="true"], .inline-text-layer:not([hidden])) .keyboard-hint { display: inline; }
}
/* Panel layout (the default): a card panel on the right with tool tabs atop it and the active
   tool's controls inline on cards below. Crop's rotate and flip ride with its frame. */
@container quadro-panel (min-width: 900px) {
  .workbench { --panel-w: 320px; --card: var(--raised); grid-template-columns: minmax(0, 1fr) var(--panel-w); grid-template-rows: 64px auto minmax(0, 1fr) 28px; }
  /* Equal columns either side of history and zoom center them over the image; Done ends over the panel.
     The file buttons keep their room, so on a narrow image the center moves right rather than touch them. */
  .toolbar { grid-template-columns: minmax(min-content, 1fr) auto minmax(0, 1fr) var(--panel-w); gap: 0; padding: 0; }
  .file-tools { grid-column: 1; margin-left: 20px; padding-right: 16px; }
  .view-tools { grid-column: 2; }
  .done-button { grid-column: 4; margin-right: 20px; }
  .workbench .stage { grid-column: 1; grid-row: 2 / 4; margin: 8px 20px 0; }
  .workbench .status-bar { grid-column: 1; grid-row: 4; }
  .workbench .tool-rail { grid-column: 2; grid-row: 2; flex-direction: row; justify-content: stretch; align-items: stretch; gap: 2px; margin: 8px 20px 0 0; padding: 4px; border-radius: var(--r-lg); background: var(--card); }
  /* Tabs share the spare room rather than the whole width, so the longest label fits beside short ones. */
  .workbench .tool-rail button { flex: 1 1 auto; width: auto; min-width: 0; height: 56px; gap: 4px; padding: 6px 0; border: 0; border-radius: var(--r-lg); color: var(--text-muted); font-size: var(--fs-xs); }
  .workbench .tool-rail button[aria-pressed="true"] { background: var(--selected); color: var(--text-strong); }
  .workbench .tool-rail svg { width: 20px; height: 20px; }
  /* Fields on cards use the editor background, so they read as set into them. */
  .workbench .tool-dock { --raised: var(--bg); grid-column: 2; grid-row: 3 / 5; display: block; min-height: 0; overflow: hidden auto; padding: 12px 20px 20px 0; scrollbar-width: thin; }
  .tool-dock > [data-panel] { display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 12px; height: auto; max-width: none; padding: 0; }
  .annotation-panel > .tool-hint, .annotation-panel > .annotation-hint, .tune-tabs { display: none; }
  .tune-controls, .strength-area, .look-strip, .background-settings, .crop-controls, .add-tools,
  .style-card > .annotation-controls, .output-size fieldset { margin: 0; padding: 16px; border: 0; border-radius: var(--r-lg); background: var(--card); }
  .add-tools button, .look-item { position: relative; border: 0; border-radius: var(--r-lg); background: transparent; color: var(--text-muted); font-size: var(--fs-xs); }
  .add-tools button:enabled:hover, .add-tools button:focus-visible,
  .look-item:enabled:hover, .look-item:focus-visible { background: var(--selected); color: var(--text-strong); }
  /* Finetune: every slider at once. */
  .tune-controls { display: grid; gap: 16px; }
  .finetune-panel .adjustment-controls[data-selected] { display: flex; }
  .adjustment-slider { width: 100%; gap: 2px; }
  .adjustment-heading { min-height: 24px; }
  .adjustment-label { font-size: var(--fs-md); }
  .adjustment-value { display: inline-flex; align-items: center; justify-content: flex-end; min-width: 48px; min-height: 24px; }
  .adjustment-reset svg { width: 16px; height: 16px; }
  /* Filters: strength above a grid of looks. */
  .strength-area { display: block; }
  .strength-card { display: flex; align-items: center; width: auto; }
  .look-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 4px; overflow: visible; -webkit-mask-image: none; mask-image: none; }
  .look-item { width: auto; height: auto; flex-direction: column; gap: 5px; padding: 6px 0 7px; }
  /* Background: one-row sliders above a grid of backgrounds, so both fit at the minimum height. */
  .background-settings { grid-template-columns: minmax(0, 1fr); gap: 12px; width: 100%; }
  .background-settings .adjustment-slider { grid-template-columns: 56px minmax(0, 1fr) 48px; align-items: center; column-gap: 8px; }
  .background-settings .adjustment-heading { display: contents; }
  .background-settings .adjustment-label { grid-area: 1 / 1; }
  .background-settings .adjustment-slider input { grid-area: 1 / 2; }
  .background-settings .adjustment-readout { grid-area: 1 / 3; justify-content: flex-end; }
  /* Crop: aspect ratios and crop fields, then rotate and flip in a card below them. */
  .crop-controls { display: grid; gap: 14px; }
  .crop-panel .geometry-tools { order: 1; gap: 2px; padding: 4px; border-radius: var(--r-lg); background: var(--card); }
  .crop-panel .geometry-tools > button { flex: 1 1 0; height: 40px; padding: 8px; border: 0; border-radius: var(--r-md); background: transparent; color: var(--text); }
  .crop-panel .geometry-tools > button:enabled:hover { background: var(--hover); color: var(--text-strong); }
  .crop-panel .geometry-tools svg { width: 20px; height: 20px; }
  .crop-ratios { flex-wrap: wrap; justify-content: flex-start; gap: 6px; overflow: visible; }
  .crop-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .crop-fields label { gap: 8px; font-size: var(--fs-sm); }
  .crop-fields input { width: 100%; height: var(--h-md); font-size: var(--fs-md); }
  /* Annotate: the drawing tools in a 4-up card on top, then the active style card below. */
  .annotation-panel { display: grid; grid-template-columns: minmax(0, 1fr); align-items: stretch; gap: 12px; }
  .add-tools { order: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; padding: 8px; }
  .add-tools button { width: auto; min-width: 0; height: 58px; flex-direction: column; gap: 5px; padding: 6px 2px; border: 0; border-radius: var(--r-md); font-size: var(--fs-xs); font-weight: 500; }
  .add-tools svg { display: block; width: 20px; height: 20px; }
  .add-tools button[aria-pressed="true"], .add-tools button[aria-pressed="true"]:hover:enabled { background: var(--on-fill); border-color: transparent; color: var(--on-text); }
  .style-controls, .style-card { display: block; order: 1; }
  .annotation-controls { display: grid; width: 100%; gap: 14px 12px; }
  .annotation-controls input { height: var(--h-md); font-size: var(--fs-md); }
  .text-controls { grid-template-columns: 64px minmax(0, 1fr); gap: 16px 12px; width: 100%; }
  .text-controls .text-content { grid-column: 1 / -1; }
  .shape-controls { grid-template-columns: auto minmax(0, 1fr); align-items: end; gap: 16px 16px; }
  .shape-controls .custom-width { grid-column: 1 / -1; width: 100%; }
  .width-control { justify-items: stretch; }
  .select-pill { width: 100%; height: var(--h-md); justify-content: space-between; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: var(--r-md); font-size: var(--fs-md); }
  [data-color-picker="stroke"] .color-trigger { width: var(--h-md); height: var(--h-md); }
  [data-color-picker="stroke"] .color-chip { flex: 0 0 28px; width: 28px; height: 28px; }
  .fill-controls { display: grid; grid-column: 1 / -1; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: end; }
  .fill-controls .color-control { justify-items: stretch; }
  [data-color-picker="fill"] .color-trigger { width: 100%; height: var(--h-md); padding: 0 12px 0 6px; gap: 8px; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--raised); justify-content: flex-start; }
  [data-color-picker="fill"] .color-trigger:hover:enabled { background: var(--hover); border-color: var(--line-selected); }
  [data-color-picker="fill"] .color-trigger:hover:enabled .color-chip { transform: none; }
  [data-color-picker="fill"] .color-trigger [data-color-label] { display: inline; }
  [data-color-picker="fill"] .color-chip { flex: 0 0 22px; width: 22px; height: 22px; }
  .fill-controls .fill-toggle { height: var(--h-md); }
  .text-controls .color-control { justify-items: stretch; }
  .text-controls .color-trigger { height: var(--h-md); border-radius: var(--r-md); }
  /* Resize: inline W/H boxes with padlock between them. */
  .output-size fieldset { flex-direction: column; align-items: stretch; gap: 14px; }
  .size-area { display: block; }
  .size-fields { width: 100%; gap: 6px; }
  .size-field { flex: 1 1 0; width: auto; min-width: 0; }
}
/* Stage layout: the tools in a labelled column on the left, the image in the middle, and the active tool's
   controls in a strip under the image. */
@container quadro-stage (min-width: 900px) {
  .workbench { grid-template-columns: 96px minmax(0, 1fr); grid-template-rows: 64px minmax(0, 1fr) 108px 20px; }
  /* Align Undo and Zoom directly over the image column, compensating for the left tool rail. */
  .toolbar { grid-template-columns: 104px minmax(0, 1fr) auto minmax(0, 1fr); gap: 0; padding: 0 24px 0 0; }
  .file-tools { grid-column: 1 / 3; padding-left: 24px; padding-right: 16px; }
  .view-tools { grid-column: 3; }
  .done-button { grid-column: 4; }
  .tool-rail { grid-column: 1; grid-row: 2 / 4; justify-content: center; gap: 4px; padding: 0 4px 24px 20px; }
  .stage { grid-column: 2; grid-row: 2; margin: 8px 24px 0 8px; }
  /* Safe centering scrolls a tall tool's controls instead of pushing them up under the image. */
  .tool-dock { grid-column: 2; grid-row: 3; align-content: safe center; min-height: 0; overflow: hidden auto; padding: 2px 24px 0 8px; }
  .tool-dock > * { max-width: 720px; }
  .status-bar { grid-column: 2; grid-row: 4; }
  .crop-panel { gap: 10px; }
  .crop-panel .geometry-tools > button { width: 36px; height: 36px; padding: 8px; border-radius: var(--r-pill); }
  .crop-controls { flex-direction: column; align-items: center; gap: 6px; }
  /* Sliders take one row: the name, the track, then the value (and Finetune's reset), so the strip stays short. */
  .finetune-panel .adjustment-slider, .strength-card .adjustment-slider { display: grid; grid-template-columns: 88px minmax(0, 1fr) 88px; align-items: center; column-gap: 12px; width: min(560px, 100%); }
  .finetune-panel .adjustment-heading, .strength-card .adjustment-heading { display: contents; }
  .finetune-panel .adjustment-label, .strength-card .adjustment-label { grid-column: 1; grid-row: 1; }
  .finetune-panel .adjustment-slider input, .strength-card .adjustment-slider input { grid-column: 2; grid-row: 1; }
  .finetune-panel .adjustment-readout, .strength-card .adjustment-readout { grid-column: 3; grid-row: 1; justify-content: flex-end; }
  /* Finetune: the chosen adjustment's slider above smaller adjustment chips. */
  .finetune-panel { gap: 10px; }
  /* Filters: strength above the looks. */
  .filter-panel { flex-direction: column; gap: 2px; }
  .look-item { padding: 2px 4px 0; gap: 3px; }
  .look-thumb { width: 56px; height: 38px; }
  .strength-card { flex: none; width: min(560px, 100%); }
  /* Annotate: style controls (Line color ring + Line width pill) above the tool pills row. */
  .tool-dock > .annotation-panel { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; max-width: 1040px; }
  .annotation-panel > .tool-hint, .annotation-panel > .annotation-hint { display: none; }
}
@container (max-width: 899px) {
  .tool-dock:has(.annotation-panel:not([hidden])) { overflow-y: auto; align-items: center; }
  .annotation-panel > .tool-hint, .annotation-panel > .annotation-hint { display: none; }
  .color-trigger { width: var(--h-sm); padding: 0; justify-content: center; border-radius: 50%; }
  .color-trigger [data-color-label] { display: none; }
  .add-tools button[aria-pressed="true"], .add-tools button[aria-pressed="true"]:hover { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
}
@container (max-width: 800px) {
  .workbench { grid-template-columns: 76px minmax(0, 1fr); grid-template-rows: 68px minmax(260px, 1fr) 136px 20px; }
  .tool-rail { padding: 8px 2px; }
  .tool-rail button { width: 72px; height: 64px; }
  .toolbar { padding: 0 16px; }
  .image-info { display: none; }
  .stage { margin: 0 12px 0 4px; }
  .tool-dock { padding: 6px 16px 0 4px; }
  .crop-controls { flex-direction: column; gap: 6px; align-items: center; }
  .annotation-panel { column-gap: 12px; grid-template-columns: 1fr; justify-items: center; }
  .output-size fieldset { gap: 10px 14px; }
}
@container (max-width: 560px) {
  .workbench { grid-template-columns: minmax(0, 1fr); grid-template-rows: 60px minmax(220px, 1fr) 140px 72px 18px; min-height: 620px; border-radius: var(--r-md); }
  .toolbar { grid-column: 1; grid-row: 1; grid-template-columns: auto minmax(0, 1fr) auto; padding: 0 12px; gap: 8px; }
  .image-info { display: none; }
  .open-button, .close-button, .revert-button, .compare-button, .natural-size { width: 36px; height: 36px; }
  .close-button, .revert-button, .compare-button, .natural-size { padding: 7px; }
  .file-tools { gap: 4px; }
  .view-tools { gap: 6px; justify-self: center; }
  .segmented { height: 36px; }
  .segmented button { width: 28px; padding: 6px; }
  .segmented button svg { width: 18px; height: 18px; }
  .zoom-tools select { width: 50px; font-size: var(--fs-sm); }
  .done-button { height: 36px; min-width: 56px; padding: 0 12px; font-size: var(--fs-md); }
  /* The toolbar has no spare width here; extend tap targets to 44px tall instead. */
  .toolbar button { position: relative; }
  .toolbar button::after { content: ''; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
  .stage { grid-column: 1; grid-row: 2; margin: 0 8px; }
  .tool-dock { grid-column: 1; grid-row: 3; padding: 6px 12px 2px; }
  .tool-rail { grid-column: 1; grid-row: 4; flex-direction: row; justify-content: center; gap: 2px; padding: 4px 8px; }
  /* Six tools share the bar: each fits its label, takes a share of the spare room, and stays a 44px target from 320px. */
  .tool-rail button { flex: 1 1 auto; width: auto; min-width: 44px; max-width: 76px; height: 60px; gap: 4px; padding: 6px 0; font-size: var(--fs-xs); }
  .filter-panel { flex-direction: column; gap: 4px; }
  .strength-card { flex: none; width: 92%; }
  .look-strip { max-width: 100%; }
  .look-thumb { width: 58px; height: 40px; }
  .tool-rail svg { width: 24px; height: 24px; }
  .status-bar { grid-column: 1; grid-row: 5; padding: 0 16px 2px; }
  .finetune-panel { gap: 8px; }
  .tune-tabs { gap: 2px; }
  .tune-tabs button { height: var(--h-sm); padding: 0 10px; font-size: var(--fs-xs); }
  .adjustment-slider { width: 92%; }
  .geometry-tools { gap: 4px; }
  .geometry-tools > button { padding: 6px; min-height: var(--h-sm); }
  .geometry-tools svg { width: 20px; height: 20px; }
  .divider { margin: 0 4px; }
  .crop-panel { gap: 10px; }
  .crop-controls { flex-direction: column; gap: 6px; align-items: center; }
  .crop-ratios button { height: 28px; padding: 0 10px; }
  .size-fields { gap: 6px; width: 100%; }
  .size-field { flex: 1 1 0; max-width: 132px; width: auto; min-width: 0; height: var(--h-md); padding: 0 10px; }
  .annotation-panel { gap: 10px; }
  .annotation-controls { gap: 8px 18px; }
  .annotation-controls label, .color-control { gap: 5px; }
  /* Leave room for selected-object controls on small screens. */
  .annotation-panel:has(.annotation-controls:not([hidden])) .annotation-hint { display: none; }
  .add-tools { gap: 2px; }
  .add-tools button { height: var(--h-sm); font-size: var(--fs-xs); padding: 0 10px; gap: 5px; }
  .add-tools button svg { width: 15px; height: 15px; }
}
@container (max-width: 400px) {
  .toolbar { padding: 0 8px; gap: 4px; }
  .open-button, .close-button, .revert-button, .compare-button, .natural-size { width: 30px; height: 30px; }
  .close-button, .revert-button, .compare-button, .natural-size { padding: 5px; }
  .open-button svg, .close-button svg, .revert-button svg, .compare-button svg, .natural-size svg { width: 16px; height: 16px; }
  .file-tools { gap: 3px; }
  .view-tools { gap: 4px; }
  .segmented { height: 30px; }
  .segmented button { width: 24px; padding: 4px; }
  .segmented button svg { width: 16px; height: 16px; }
  .zoom-tools select { width: 42px; font-size: var(--fs-xs); padding: 0 2px; }
  .done-button { height: 30px; min-width: 48px; padding: 0 9px; font-size: var(--fs-sm); }
  .tune-tabs button { padding: 0 8px; }
  .shape-controls { column-gap: 12px; row-gap: 4px; }
  .select-pill { padding: 0 8px 0 10px; gap: 5px; font-size: var(--fs-xs); }
  .fill-toggle { gap: 4px; font-size: var(--fs-xs); }
  .add-tools { gap: 2px; }
  .add-tools button { padding: 0 8px; gap: 4px; }
  .add-tools button svg { width: 14px; height: 14px; }
}
@container (max-width: 340px) {
  /* Wider system fonts need all of the bar's width for six labels. */
  .tool-rail { gap: 0; padding: 4px 2px; }
  .toolbar { padding: 0 4px; gap: 2px; }
  .open-button, .close-button, .revert-button, .compare-button, .natural-size { width: 25px; height: 26px; }
  .close-button, .revert-button, .compare-button, .natural-size { padding: 3px; }
  .open-button svg, .close-button svg, .revert-button svg, .compare-button svg, .natural-size svg { width: 15px; height: 15px; }
  .file-tools { gap: 2px; }
  .view-tools { gap: 3px; }
  .segmented { height: 26px; }
  .segmented button { width: 24px; padding: 3px; }
  .segmented button svg { width: 14px; height: 14px; }
  .zoom-tools select { width: 34px; }
  .done-button { height: 26px; min-width: 42px; padding: 0 7px; font-size: var(--fs-xs); }
  .tune-tabs button { padding: 0 7px; }
  .add-tools { gap: 1px; }
  .add-tools button { padding: 0 6px; gap: 3px; }
}
/* Crop only: the top bar, the image, and one strip of orientation and aspect-ratio controls at every
   width, short enough for a dialog on a phone. Its selectors outrank the width queries above. */
:host([data-crop-only]) .workbench { grid-template-columns: minmax(0, 1fr); grid-template-rows: 56px minmax(0, 1fr) auto 20px; min-height: 360px; }
:host([data-crop-only]) :is(.tool-rail, .open-button, .compare-button, .zoom-tools, .natural-size, .empty-preview span, .keyboard-hint, #annotation-summary) { display: none; }
:host([data-crop-only]) .toolbar { grid-column: 1; grid-row: 1; }
:host([data-crop-only]) .stage { grid-column: 1; grid-row: 2; margin: 0 12px; }
:host([data-crop-only]) .tool-dock { grid-column: 1; grid-row: 3; padding: 8px 12px 0; }
:host([data-crop-only]) .crop-panel { flex-direction: row; flex-wrap: wrap; justify-content: center; gap: 8px 16px; }
:host([data-crop-only]) .crop-controls { flex-direction: row; }
:host([data-crop-only]) .status-bar { grid-column: 1; grid-row: 4; padding: 0 16px 2px; }
`;
