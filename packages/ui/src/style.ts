// Spells a rail selector out for each adjustment. WebKit misses :has() restyles when :hover or
// :focus-visible sit inside :is(), so every state gets its own plain selector.
const eachAdjustment = (...patterns: string[]): string => ['brightness', 'contrast', 'saturation', 'exposure']
  .flatMap(key => patterns.map(pattern => pattern.replaceAll('$', key))).join(',\n  ');

export const styles = `
:host { display: block; min-width: 0; height: 100%; container-type: inline-size; container-name: quadro-panel; }
/* Each desktop layout's rules query the container by its layout's name. */
:host([data-layout="stage"]) { container-name: quadro-stage; }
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
  /* Slide-outs are frosted glass over the photo; without backdrop blur they stay solid. */
  --glass: var(--overlay); --glass-blur: none;
  --checker: repeating-conic-gradient(#75747d 0% 25%, #34343b 0% 50%) 0 0 / 8px 8px;
  all: initial; box-sizing: border-box; color-scheme: dark; display: grid; grid-template-columns: 104px minmax(0, 1fr); grid-template-rows: 76px minmax(260px, 1fr) 108px 20px; width: 100%; height: 100%; min-height: 620px; background: var(--bg); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: var(--fs-md); line-height: 1.4; text-align: start; font-synthesis: none; -webkit-font-smoothing: antialiased;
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
button, select, input, summary, .open-button { transition: background-color .12s ease, border-color .12s ease, color .12s ease; }
button:active:enabled { background: var(--selected); }
input:hover:enabled:not(:focus), select:hover:enabled:not(:focus) { border-color: var(--line-selected); }
@media (prefers-reduced-motion: reduce) { .workbench, .workbench * { transition: none !important; } }
button:focus-visible, input:focus-visible, select:focus-visible, canvas:focus-visible, .open-button:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
input:focus-visible, select:focus-visible { outline-offset: 1px; }
[hidden] { display: none !important; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.toolbar { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; padding: 0 24px; gap: 16px; }
.file-tools { display: flex; align-items: center; min-width: 0; gap: 12px; }
.open-button { display: flex; align-items: center; justify-content: center; position: relative; width: var(--h-lg); height: var(--h-lg); border: 1px solid var(--line); border-radius: var(--r-pill); overflow: hidden; flex: 0 0 auto; cursor: pointer; }
.open-button:hover { background: var(--hover); color: var(--text-strong); }
.open-button input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.revert-button { flex: 0 0 auto; width: var(--h-lg); height: var(--h-lg); padding: 8px; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--selected); color: var(--text); }
.revert-button:hover:enabled { background: var(--selected-hover); }
.revert-button[data-unchanged] { opacity: .38; }
.image-info { color: var(--text-faint); font-size: var(--fs-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
.tool-rail { grid-column: 1; grid-row: 2 / 4; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 12px 12px 12px 16px; }
.tool-rail button { flex: 0 0 auto; width: 76px; height: 80px; flex-direction: column; gap: 8px; padding: 8px 4px; border: 1px solid var(--line); border-radius: var(--r-md); font-size: var(--fs-md); }
.tool-rail svg { width: 24px; height: 24px; }
.tool-rail button[aria-pressed="true"] { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.stage { grid-column: 2; grid-row: 2; position: relative; min-width: 0; min-height: 0; overflow: hidden; margin: 0 20px 0 12px; }
.stage canvas, .selection-overlay, .crop-overlay { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stage canvas { cursor: crosshair; }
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
/* Rotate and flip ride with the crop frame on desktop; narrower layouts keep them in the panel. */
.crop-bar { display: none; }
.selection-delete:hover:enabled { background: var(--danger-fill); color: var(--danger-text); }
.selection-overlay { overflow: hidden; pointer-events: none; touch-action: none; }
.selection-overlay[data-drawing-shape] { pointer-events: all; cursor: crosshair; }
/* Round only the crop shade: rounding the stage would clip clicks near its corners in Firefox. */
.crop-overlay { touch-action: none; border-radius: var(--r-md); overflow: hidden; }
[data-resize-corner], [data-line-endpoint] { cursor: crosshair; }
[data-crop-frame] { cursor: move; }
[data-crop-grid] { opacity: 0; transition: opacity .12s ease; }
.crop-overlay[data-dragging] [data-crop-grid] { opacity: 1; }
[data-crop-corner="nw"], [data-crop-corner="se"] { cursor: nwse-resize; }
[data-crop-corner="ne"], [data-crop-corner="sw"] { cursor: nesw-resize; }
.empty-preview { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--text-faint); pointer-events: none; }
.empty-preview svg { width: 44px; height: 44px; stroke-width: 1.25; margin-bottom: 4px; }
.empty-preview strong { color: var(--text); font-size: var(--fs-xl); font-weight: 500; }
.empty-preview span { font-size: var(--fs-md); }
.tool-dock { grid-column: 2; grid-row: 3; display: grid; align-items: center; justify-items: center; min-width: 0; padding: 12px 24px 0 12px; }
.tool-dock > * { width: 100%; max-width: 860px; }
.finetune-panel { position: relative; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.orientation-label, .adjustment-label, .adjustment-reset { display: none; }
.tune-controls { width: 100%; }
.adjustment-controls { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.adjustment-controls[data-selected="false"] { display: none; }
.adjustment-slider { display: grid; gap: 4px; width: min(480px, 76%); }
.adjustment-heading { grid-row: 2; display: flex; align-items: center; justify-content: center; }
.adjustment-readout { display: flex; align-items: center; gap: 4px; }
.adjustment-slider input { grid-row: 1; width: 100%; height: 24px; margin: 0; appearance: none; background: transparent; cursor: ew-resize; accent-color: var(--text-strong); }
.adjustment-slider input::-webkit-slider-runnable-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, var(--slider-fill) var(--range-fill), var(--slider-track) var(--range-fill)); }
.adjustment-slider input::-moz-range-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, var(--slider-fill) var(--range-fill), var(--slider-track) var(--range-fill)); }
.adjustment-slider input::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-slider input::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-value { font-size: var(--fs-md); color: var(--text-muted); font-variant-numeric: tabular-nums; min-height: 18px; }
.tune-tabs { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.tune-tabs button { height: var(--h-md); padding: 0 16px; border-radius: var(--r-pill); font-size: var(--fs-md); }
.tune-tabs button[aria-pressed="true"] { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.tune-tabs button[aria-pressed="true"]:disabled { opacity: 1; }
.tune-tabs svg { display: none; }
/* Filters: the strength slider beside a strip of looks, each with a thumbnail of the photo. */
.filter-panel { display: flex; align-items: center; justify-content: center; gap: 16px; min-width: 0; }
.strength-area { display: contents; }
.strength-item { display: none; }
.strength-card { flex: 0 0 200px; min-width: 0; }
.strength-card .adjustment-slider { width: 100%; }
.filter-looks { display: flex; gap: 4px; min-width: 0; padding: 3px; overflow-x: auto; scrollbar-width: none; }
.filter-looks::-webkit-scrollbar { display: none; }
.look-item { flex: 0 0 auto; flex-direction: column; gap: 4px; padding: 4px 4px 2px; border: 0; border-radius: var(--r-md); color: var(--text-muted); font-size: var(--fs-xs); }
.look-thumb { display: block; width: 64px; height: 44px; border-radius: var(--r-sm); background: var(--raised); }
.look-item[aria-pressed="true"] { color: var(--text-strong); }
.look-item[aria-pressed="true"] .look-thumb { outline: 2px solid var(--on); outline-offset: 1px; }
.geometry-tools { display: flex; justify-content: center; align-items: center; gap: 4px; }
.geometry-tools > button { min-height: var(--h-md); }
.divider { width: 1px; height: 20px; background: var(--line); margin: 0 8px; }
.pill-button { height: var(--h-md); padding: 0 16px; border-color: var(--line-strong); border-radius: var(--r-pill); font-size: var(--fs-md); }
.pill-button[aria-pressed="true"] { background: var(--on-fill); border-color: var(--on); color: var(--on-text); }
.tool-options { position: relative; font-size: var(--fs-xs); color: var(--text-muted); }
.tool-options summary { display: inline-flex; align-items: center; gap: 8px; height: 28px; list-style: none; cursor: pointer; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: var(--r-pill); }
.tool-options summary::-webkit-details-marker { display: none; }
/* A chevron replaces the native disclosure triangle; it flips while open. */
.tool-options summary::after { content: ''; width: 5px; height: 5px; margin-top: -3px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.tool-options[open] > summary::after { margin-top: 3px; transform: rotate(-135deg); }
.tool-options summary:hover, .tool-options[open] > summary { background: var(--hover); color: var(--text-strong); }
.tool-options summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.finetune-panel > .tool-options { position: absolute; right: 0; bottom: 0; }
.tool-menu { position: absolute; bottom: calc(100% + 8px); right: 0; z-index: 2; min-width: 160px; padding: 4px; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--overlay); box-shadow: var(--shadow-pop); }
.tool-menu button { width: 100%; justify-content: start; padding: 8px 12px; border-radius: var(--r-sm); font-size: var(--fs-sm); color: var(--text); }
.crop-panel { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.crop-controls { display: flex; align-items: end; justify-content: center; gap: 12px; }
.crop-fields { display: flex; gap: 8px; }
.crop-area { display: none; }
/* The crop frame takes focus while dragged, only to keep Escape and field commits in the editor. */
.crop-overlay:focus { outline: none; }
.crop-fields label, .size-fields > label:not(.aspect-lock) { display: grid; gap: 4px; color: var(--text-muted); font-size: var(--fs-xs); }
input[type="number"] { appearance: textfield; }
input[type="number"]::-webkit-inner-spin-button, input[type="number"]::-webkit-outer-spin-button { appearance: none; margin: 0; }
input[type="number"] { width: 72px; min-width: 0; height: var(--h-sm); padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); font-size: var(--fs-sm); color: var(--text); font-variant-numeric: tabular-nums; }
.annotation-panel { display: grid; grid-template-columns: minmax(0, 1fr); justify-content: center; row-gap: 8px; align-items: center; }
.add-tools { display: flex; gap: 8px; }
/* Fields sit in the panel; only the desktop rail turns them into slide-outs with items of their own. */
.style-controls, .style-card, .size-area { display: contents; }
.style-item, .size-item, .natural-size { display: none; }
.annotation-controls { grid-column: 1 / -1; display: grid; align-items: end; gap: 12px; width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; }
.annotation-controls label { display: grid; gap: 8px; min-width: 0; font-size: var(--fs-xs); color: var(--text-muted); }
.annotation-controls input { width: 100%; min-width: 0; height: var(--h-sm); padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); color: var(--text); font-size: var(--fs-md); }
.text-controls { grid-template-columns: minmax(80px, 1fr) 60px 112px; }
.shape-controls, .shape-controls[data-kind="line"] { grid-template-columns: minmax(112px, 1fr) minmax(112px, 1fr); }
.shape-controls .custom-width { grid-column: 1 / -1; order: 1; }
.fill-controls { display: contents; }
.annotation-controls .fill-toggle { display: flex; align-items: center; align-self: end; gap: 8px; min-height: var(--h-sm); white-space: nowrap; }
.fill-toggle input[type="checkbox"] { width: 14px; height: 14px; padding: 0; margin: 0; accent-color: var(--on); }
.width-control select { width: 100%; min-width: 0; height: var(--h-md); padding: 0 32px 0 12px; appearance: none; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--raised) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6' fill='none' stroke='%23a9b0af' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1 1l4 4 4-4'/%3E%3C/svg%3E") no-repeat right 14px center; color: var(--text); font-size: var(--fs-sm); cursor: pointer; }
.color-control { display: grid; min-width: 0; gap: 8px; }
.color-label { color: var(--text-muted); font-size: var(--fs-xs); }
.color-trigger { width: 100%; height: var(--h-md); padding: 0 12px 0 4px; gap: 8px; justify-content: flex-start; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--raised); color: var(--text); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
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
.tool-hint, .annotation-hint { grid-column: 1 / -1; margin: 0; text-align: center; color: var(--text-faint); font-size: var(--fs-xs); line-height: 1.5; }
.annotation-hint { color: var(--text-muted); }
.count { display: none; }
.output-size fieldset { display: flex; align-items: end; justify-content: center; flex-wrap: wrap; gap: 24px; border: 0; padding: 0; margin: 0; min-width: 0; }
.size-fields { display: flex; align-items: end; gap: 12px; }
.size-fields input[type="number"] { width: 88px; }
.aspect-lock { display: flex; align-items: center; align-self: end; gap: 8px; min-height: var(--h-sm); font-size: var(--fs-xs); color: var(--text-muted); }
.aspect-lock input { margin: 0; accent-color: var(--on); }
.status-bar { grid-column: 2; grid-row: 4; display: flex; align-items: center; justify-content: flex-end; min-width: 0; padding: 0 24px 4px 12px; color: var(--text-faint); font-size: var(--fs-xs); }
.status-bar p { margin: 0 auto 0 0; }
.status-bar [data-kind="info"], .status-bar p:not([data-kind]) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.status-bar [data-kind="error"] { color: var(--danger); }
.keyboard-hint { display: none; }
@container (width > 560px) {
  /* Escape only matters while a drawing tool is armed or text is typed on the image. */
  .workbench:has(.add-tools [aria-pressed="true"], .inline-text-layer:not([hidden])) .keyboard-hint { display: inline; }
}
/* Panel layout (the default). */
@container quadro-panel (min-width: 900px) {
  /* The image on the left, then the active tool's options and the tools in two rails on the right, so
     choosing a tool, adjusting it, and pressing Done happen in one corner. Every tool leaves the image the
     same room. */
  .workbench { --rail-w: 80px; --options-w: 108px; grid-template-columns: minmax(0, 1fr) var(--options-w) var(--rail-w); grid-template-rows: 64px minmax(0, 1fr) 28px; }
  /* Equal columns either side of history and zoom center them over the image; Done ends over the tools. */
  .toolbar { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) var(--options-w) var(--rail-w); gap: 0; padding: 0; }
  .file-tools { grid-column: 1; margin-left: 20px; padding-right: 16px; }
  .view-tools { grid-column: 2; }
  .done-button { grid-column: 4 / 6; margin-right: 12px; }
  .workbench .tool-rail { grid-column: 3; grid-row: 2 / 4; flex-direction: column; justify-content: center; align-items: stretch; gap: 4px; padding: 0 12px 24px 8px; }
  .workbench .tool-rail button { width: auto; height: 64px; gap: 6px; padding: 6px 0; border: 0; border-radius: var(--r-lg); color: var(--text-muted); font-size: var(--fs-xs); }
  .workbench .tool-rail button[aria-pressed="true"] { background: var(--selected); color: var(--text-strong); }
  .workbench .tool-rail svg { width: 24px; height: 24px; }
  .workbench .stage { grid-column: 1; grid-row: 2; margin: 8px 20px 0; }
  .workbench .status-bar { grid-column: 1; grid-row: 3; }
  /* A control slides out over the image's edge while its item is hovered or keyboard-focused, stays while it
     is in use, and stays open after a click, tap or Enter until focus moves elsewhere. Fields in the
     slide-outs use the editor background, so they read as set into them. */
  .workbench .tool-dock { --raised: var(--bg); grid-column: 2; grid-row: 2 / 4; display: block; min-height: 0; padding: 0; }
  .tool-dock > [data-panel] { display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: 0; height: 100%; max-width: none; padding: 0 8px 24px 20px; }
  .finetune-panel > .tool-options, .resize-panel .tool-options, .annotation-panel > .tool-hint, .annotation-panel > .annotation-hint { display: none; }
  .tune-tabs button, .geometry-tools button, .crop-area, .add-tools button, .style-item, .size-item, .natural-size, .strength-item, .look-item { position: relative; width: 80px; height: 64px; flex-direction: column; gap: 6px; padding: 6px 0; border: 0; border-radius: var(--r-lg); background: transparent; color: var(--text-muted); font-size: var(--fs-xs); }
  .tune-tabs svg, .geometry-tools svg, .crop-area svg, .add-tools svg, .style-item svg, .size-item svg, .natural-size svg { display: block; width: 24px; height: 24px; }
  .tune-tabs { flex-direction: column; flex-wrap: nowrap; gap: 4px; }
  .tune-tabs button[aria-pressed] { background: transparent; color: var(--text-muted); }
  .tune-tabs button[aria-pressed="true"]:disabled { opacity: .38; }
  .tune-tabs button:enabled:hover, .tune-tabs button:focus-visible, .geometry-tools button:enabled:hover, .geometry-tools button:focus-visible,
  .add-tools button:enabled:hover, .add-tools button:focus-visible, .natural-size:enabled:hover, .natural-size:focus-visible,
  .look-item:enabled:hover, .look-item:focus-visible,
  .strength-area:hover > .strength-item:enabled, .strength-area:focus-within > .strength-item, .strength-area[data-open] > .strength-item,
  .size-area:hover > .size-item:enabled, .size-area:focus-within > .size-item, .size-area[data-open] > .size-item,
  .crop-controls:hover > .crop-area:enabled, .crop-controls:focus-within > .crop-area, .crop-controls[data-open] > .crop-area,
  .style-controls:hover > .style-item:enabled, .style-controls:focus-within > .style-item, .style-controls[data-open] > .style-item, .style-controls:has(:popover-open) > .style-item,
  ${eachAdjustment('.finetune-panel:has([data-$-controls][data-open]) [data-$]', '.finetune-panel:has([data-$-controls]:hover) [data-$]')} { background: var(--selected); color: var(--text-strong); }
  /* With the sliders hidden, a dot marks each adjustment that is away from neutral. */
  .tune-tabs button::after { content: ''; position: absolute; top: 12px; right: 22px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); opacity: 0; transition: opacity .15s ease; }
  .tune-tabs button[data-changed]::after { opacity: 1; }
  /* One slide-out per item, in rows that line up with the rail. */
  /* The panel's 20px leading padding puts each slider 12px from its item. */
  .tune-controls { position: absolute; z-index: 2; top: 0; bottom: 24px; right: calc(100% - 8px); width: 280px; display: grid; grid-auto-rows: 64px; align-content: center; gap: 4px; pointer-events: none; }
  .adjustment-controls[data-selected] { position: relative; display: flex; justify-content: center; height: 64px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: var(--r-lg); background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); box-shadow: var(--shadow-pop); pointer-events: auto;
    visibility: hidden; opacity: 0; translate: 16px 0; transition: opacity .15s ease .2s, translate .15s ease .2s, visibility 0s linear .35s; }
  /* Bridges the gap to the rail so the pointer can cross from an item to its slider. */
  .adjustment-controls::after { content: ''; position: absolute; top: -1px; bottom: -1px; left: 100%; width: 13px; }
  ${eachAdjustment('.finetune-panel:has([data-$]:enabled:hover) [data-$-controls]', '.finetune-panel:has([data-$]:focus-visible) [data-$-controls]')},
  .adjustment-controls[data-selected][data-open], .adjustment-controls[data-selected]:hover,
  .adjustment-controls[data-selected]:has(:focus-visible), .adjustment-controls[data-selected]:has(:active) { visibility: visible; opacity: 1; translate: none; transition: opacity .15s ease, translate .15s ease, visibility 0s; }
  .adjustment-slider { width: 100%; gap: 2px; }
  .adjustment-heading { grid-row: 1; justify-content: space-between; min-height: 24px; }
  .adjustment-label { display: block; color: var(--text); font-size: var(--fs-md); font-weight: 500; }
  .adjustment-value { display: inline-flex; align-items: center; justify-content: flex-end; min-width: 48px; min-height: 24px; color: var(--text-muted); font-size: var(--fs-sm); }
  .adjustment-reset { display: inline-flex; width: 24px; height: 24px; padding: 4px; border-radius: var(--r-sm); color: var(--text-muted); }
  .adjustment-reset svg { width: 16px; height: 16px; }
  .adjustment-slider input { grid-row: 2; }
  /* Crop: rotate and flip act straight from the rail; the crop area's fields slide out from their item.
     Two-line captions keep every Crop item the same height and every name whole. */
  .geometry-tools { flex-direction: column; gap: 4px; }
  .geometry-tools .divider { width: auto; height: 8px; margin: 0; background: none; }
  .crop-panel .geometry-tools button, .crop-area { height: 72px; gap: 5px; white-space: normal; line-height: 13px; }
  .orientation-label, .crop-area span { display: block; width: min-content; text-align: center; }
  .crop-controls, .style-controls { position: relative; display: block; margin-top: 16px; }
  .size-area, .strength-area { position: relative; display: block; }
  .crop-area, .style-item, .size-item, .natural-size, .strength-item { display: flex; }
  .crop-fields, .style-card, .size-fields, .strength-card { position: absolute; z-index: 2; top: 50%; right: calc(100% + 12px); width: 280px;
    visibility: hidden; opacity: 0; translate: 16px -50%; transition: opacity .15s ease .2s, translate .15s ease .2s, visibility 0s linear .35s; }
  /* The style card draws its surface on the selected object's fieldset, so color pickers open beside it. */
  .crop-fields, .size-fields, .strength-card, .style-card > .annotation-controls { border: 1px solid var(--line-strong); border-radius: var(--r-lg); background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); box-shadow: var(--shadow-pop); }
  .crop-fields, .size-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 14px 16px 16px; }
  .style-card { display: block; }
  .style-card > .annotation-controls { padding: 16px; }
  .crop-fields::after, .style-card::after, .size-fields::after, .strength-card::after { content: ''; position: absolute; top: -1px; bottom: -1px; left: 100%; width: 13px; }
  /* The style card also stays while its color picker is open, since the picker opens beside it. */
  .crop-controls:hover > .crop-fields, .crop-controls:focus-within > .crop-fields, .crop-controls[data-open] > .crop-fields,
  .size-area:hover > .size-fields, .size-area:focus-within > .size-fields, .size-area[data-open] > .size-fields,
  .strength-area:hover > .strength-card, .strength-area:focus-within > .strength-card, .strength-area[data-open] > .strength-card,
  .strength-area:has(:active) > .strength-card,
  .style-controls:hover > .style-card, .style-controls:focus-within > .style-card, .style-controls[data-open] > .style-card,
  .style-controls:has(:popover-open) > .style-card { visibility: visible; opacity: 1; translate: 0 -50%; transition: opacity .15s ease, translate .15s ease, visibility 0s; }
  .crop-fields label, .size-fields > label:not(.aspect-lock) { gap: 8px; font-size: var(--fs-sm); }
  .crop-fields input, .size-fields input[type="number"] { width: 100%; height: var(--h-md); font-size: var(--fs-md); }
  /* Annotate: the drawing tools and Text are rail items; the selected object's style slides out from its item. */
  .add-tools { flex-direction: column; gap: 4px; }
  .add-tools button[aria-pressed="true"], .add-tools button[aria-pressed="true"]:hover { background: var(--on-fill); color: var(--on-text); }
  .text-controls { grid-template-columns: 64px minmax(0, 1fr); gap: 16px 12px; }
  .text-controls .text-content { grid-column: 1 / -1; }
  .annotation-controls input { height: var(--h-md); }
  .shape-controls, .shape-controls[data-kind="line"] { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .fill-controls { display: grid; grid-column: 1 / -1; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .annotation-controls .fill-toggle { min-height: var(--h-md); }
  /* Filters: Strength shows its value and slides out its slider; the looks scroll when they do not fit.
     Size containment keeps the long looks column from growing an auto-height editor. */
  .filter-panel { contain: size; }
  .strength-figure { display: block; height: 22px; font-size: var(--fs-lg); font-weight: 600; line-height: 22px; font-variant-numeric: tabular-nums; }
  .strength-card { display: flex; align-items: center; height: 64px; padding: 0 16px; }
  .strength-item:disabled + .strength-card { display: none; }
  .filter-looks { flex: 0 1 auto; flex-direction: column; gap: 4px; min-height: 0; margin-top: 16px; padding: 0; overflow: hidden auto; }
  .look-item { height: auto; gap: 5px; padding: 6px 0 7px; }
  /* Resize: Natural size acts straight from the rail; the size fields slide out from their item. */
  .output-size fieldset { flex-direction: column; align-items: stretch; gap: 16px; }
  .aspect-lock { grid-column: 1 / -1; }

  /* Panel: a card panel on the right. The tools are tabs atop it, and the active tool's controls show
     inline on cards below, without slide-outs. These rules override the rails above. */
  .workbench { --panel-w: 320px; --card: var(--raised); grid-template-columns: minmax(0, 1fr) var(--panel-w); grid-template-rows: 64px auto minmax(0, 1fr) 28px; }
  .toolbar { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) var(--panel-w); }
  .file-tools { grid-column: 1; }
  .view-tools { grid-column: 2; }
  .done-button { grid-column: 4; margin-right: 20px; }
  .workbench .stage { grid-column: 1; grid-row: 2 / 4; }
  .workbench .status-bar { grid-column: 1; grid-row: 4; }
  .workbench .tool-rail { grid-column: 2; grid-row: 2; flex-direction: row; justify-content: stretch; gap: 2px; margin: 8px 20px 0 0; padding: 4px; border-radius: var(--r-lg); background: var(--card); }
  .workbench .tool-rail button { flex: 1 1 0; min-width: 0; height: 56px; gap: 4px; padding: 6px 0; }
  .workbench .tool-rail svg { width: 20px; height: 20px; }
  .workbench .tool-dock { grid-column: 2; grid-row: 3 / 5; overflow: hidden auto; padding: 12px 20px 20px 0; scrollbar-width: thin; }
  .tool-dock > [data-panel] { justify-content: flex-start; gap: 12px; height: auto; padding: 0; contain: none; }
  .tune-controls, .strength-area, .filter-looks, .geometry-tools, .crop-fields, .add-tools,
  .style-card > .annotation-controls, .output-size fieldset { position: static; margin: 0; padding: 16px; border: 0; border-radius: var(--r-lg); background: var(--card); box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
  .crop-fields, .size-fields, .strength-card, .style-card, .tune-controls, .adjustment-controls[data-selected] {
    position: static; width: auto; visibility: visible; opacity: 1; translate: none; transition: none; pointer-events: auto; }
  .crop-fields::after, .style-card::after, .size-fields::after, .strength-card::after, .adjustment-controls::after { content: none; }
  .tune-tabs, .crop-area, .style-item, .size-item, .strength-item { display: none; }
  /* The rails' hover, focus and open states used to slide these cards out; at matching specificity, keep them
     in place. */
  :is(.crop-controls, .size-area, .strength-area, .style-controls):is(*, :hover, :focus-within, [data-open], :has(:active), :has(:popover-open)) > :is(.crop-fields, .size-fields, .strength-card, .style-card) { translate: none; transition: none; }
  .finetune-panel .adjustment-controls:is(*, :hover, [data-open], :has(:focus-visible), :has(:active)) { translate: none; transition: none; }
  /* Finetune: every slider at once. */
  .tune-controls { display: grid; grid-auto-rows: auto; align-content: start; gap: 16px; }
  .finetune-panel .adjustment-controls, .finetune-panel .adjustment-controls[data-selected] { display: flex; height: auto; padding: 0; border: 0; background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
  /* Filters: strength above a grid of looks. */
  .strength-card, .strength-item:disabled + .strength-card { display: flex; height: auto; padding: 0; border: 0; background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
  .filter-looks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 4px; overflow: visible; }
  .look-item { width: auto; }
  /* Crop: orientation actions in a row, then the crop area's fields. */
  .geometry-tools { flex-direction: row; gap: 4px; }
  .geometry-tools .divider { display: none; }
  .crop-panel .geometry-tools button { flex: 1 1 0; width: auto; min-width: 0; }
  .crop-controls { margin: 0; }
  .crop-fields { display: grid; }
  /* Annotate: the drawing tools in a row, then the selected object's style. */
  .add-tools { flex-direction: row; gap: 4px; }
  .add-tools button { flex: 1 1 0; width: auto; min-width: 0; }
  .style-controls { margin: 0; }
  .style-card { display: block; }
  /* Rotate and flip ride with the crop frame, so they stay next to the work. */
  .crop-bar:not([hidden]) { position: absolute; z-index: 1; display: flex; align-items: center; gap: 2px; padding: 4px; translate: -50% 0; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); box-shadow: var(--shadow-sm); }
  .crop-bar button { width: 36px; height: 36px; padding: 8px; border: 0; border-radius: var(--r-pill); background: transparent; color: var(--text); }
  .crop-bar button:enabled:hover { background: var(--hover); color: var(--text-strong); }
  .crop-bar svg { width: 20px; height: 20px; }
  .crop-bar-divider { width: 8px; }
  .crop-panel .geometry-tools { display: none; }
  /* Resize: the size fields, then Natural size. */
  .size-fields { display: grid; padding: 0; border: 0; background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
  .natural-size { flex-direction: row; width: auto; height: var(--h-md); gap: 8px; }
}
/* Stage layout: the tools in a labelled column on the left, the image in the middle, and the active tool's
   controls in a strip under the image; Crop's rotate and flip ride with its frame. The strip reuses the inline
   controls narrower editors have, and its fixed height keeps the image one size across tools. */
@container quadro-stage (min-width: 900px) {
  .workbench { grid-template-columns: 96px minmax(0, 1fr); grid-template-rows: 64px minmax(0, 1fr) 88px 20px; }
  .file-tools { padding-left: 4px; }
  .tool-rail { grid-column: 1; grid-row: 2 / 4; justify-content: center; gap: 4px; padding: 0 4px 24px 20px; }
  .tool-rail button { width: 72px; height: 64px; gap: 6px; padding: 6px 0; border: 0; border-radius: var(--r-lg); color: var(--text-muted); font-size: var(--fs-xs); }
  .tool-rail button[aria-pressed="true"] { background: var(--selected); color: var(--text-strong); }
  .stage { grid-column: 2; grid-row: 2; margin: 8px 24px 0 8px; }
  /* Safe centering scrolls a tall tool's controls instead of pushing them up under the image. */
  .tool-dock { grid-column: 2; grid-row: 3; align-content: safe center; min-height: 0; overflow: hidden auto; padding: 2px 24px 0 8px; }
  .tool-dock > * { max-width: 720px; }
  .status-bar { grid-column: 2; grid-row: 4; }
  .crop-bar:not([hidden]) { position: absolute; z-index: 1; display: flex; align-items: center; gap: 2px; padding: 4px; translate: -50% 0; border: 1px solid var(--line-strong); border-radius: var(--r-pill); background: var(--glass); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); box-shadow: var(--shadow-sm); }
  .crop-bar button { width: 36px; height: 36px; padding: 8px; border: 0; border-radius: var(--r-pill); background: transparent; color: var(--text); }
  .crop-bar button:enabled:hover { background: var(--hover); color: var(--text-strong); }
  .crop-bar svg { width: 20px; height: 20px; }
  .crop-bar-divider { width: 8px; }
  .crop-panel .geometry-tools { display: none; }
  /* Sliders take one row: the name, the track, then the value (and Finetune's reset), so the strip stays short. */
  .finetune-panel .adjustment-slider, .strength-card .adjustment-slider { display: grid; grid-template-columns: 88px minmax(0, 1fr) 88px; align-items: center; column-gap: 12px; width: min(560px, 100%); }
  .finetune-panel .adjustment-heading, .strength-card .adjustment-heading { display: contents; }
  .finetune-panel .adjustment-label, .strength-card .adjustment-label { grid-column: 1; grid-row: 1; display: block; color: var(--text); font-size: var(--fs-sm); font-weight: 500; }
  .finetune-panel .adjustment-slider input, .strength-card .adjustment-slider input { grid-column: 2; grid-row: 1; }
  .finetune-panel .adjustment-readout, .strength-card .adjustment-readout { grid-column: 3; grid-row: 1; justify-content: flex-end; }
  .finetune-panel .adjustment-reset { display: inline-flex; width: 24px; height: 24px; padding: 4px; border-radius: var(--r-sm); color: var(--text-muted); }
  .finetune-panel .adjustment-reset svg { width: 16px; height: 16px; }
  /* Finetune: the chosen adjustment's slider above smaller adjustment chips; its reset replaces More. */
  .finetune-panel { gap: 10px; }
  .tune-tabs button { height: var(--h-sm); padding: 0 14px; font-size: var(--fs-sm); }
  .finetune-panel > .tool-options { display: none; }
  /* Filters: strength above the looks. */
  .filter-panel { flex-direction: column; gap: 4px; }
  .look-item { padding: 2px 4px 0; gap: 3px; }
  .look-thumb { width: 56px; height: 38px; }
  .strength-card { flex: none; width: min(560px, 100%); }
  /* Annotate: the drawing tools and the selected object's style side by side in one centered row, wrapping
     only when the strip is narrow; the empty scene's hint sits under the tools. */
  .tool-dock > .annotation-panel { display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 6px 24px; max-width: 1040px; }
  .annotation-panel > .tool-hint { flex-basis: 100%; }
  .annotation-panel .annotation-controls { flex: 0 1 560px; width: auto; min-width: 0; }
  /* The selection's handles already say what can be dragged; the empty scene's hint stays. */
  .annotation-panel > .annotation-hint { display: none; }
  /* Resize: Natural size acts directly; More held only that. */
  .resize-panel .tool-options { display: none; }
  .natural-size { display: inline-flex; height: var(--h-md); padding: 0 14px; border: 1px solid var(--line-strong); border-radius: var(--r-pill); }
  .shape-controls { grid-template-columns: minmax(90px, 1.5fr) minmax(44px, 1fr) auto minmax(44px, 1fr); column-gap: 8px; }
  .shape-controls[data-kind="line"] { grid-template-columns: minmax(112px, 1fr) minmax(112px, 1fr); }
}
@container (max-width: 800px) {
  .workbench { grid-template-columns: 80px minmax(0, 1fr); grid-template-rows: 76px minmax(260px, 1fr) 144px 20px; }
  .tool-rail { padding-left: 8px; padding-right: 4px; }
  .tool-rail button { width: 64px; height: 72px; font-size: var(--fs-xs); }
  .toolbar { padding: 0 16px; }
  .image-info { display: none; }
  .stage { margin-right: 12px; margin-left: 4px; }
  .tool-dock { padding-right: 16px; }
  .finetune-panel > .tool-options { position: relative; align-self: center; }
  .crop-controls { flex-direction: column; gap: 8px; align-items: center; }
  .annotation-panel { column-gap: 12px; grid-template-columns: 1fr; justify-items: center; }
  .output-size fieldset { gap: 12px; }
}
@container (max-width: 899px) {
  .tool-dock:has(.annotation-panel:not([hidden])) { overflow-y: auto; align-items: start; }
  .shape-controls { grid-template-columns: minmax(90px, 1.5fr) minmax(44px, 1fr) auto minmax(44px, 1fr); column-gap: 8px; }
  .shape-controls[data-kind="line"] { grid-template-columns: minmax(112px, 1fr) 64px; }
  .color-trigger { justify-content: center; padding: 0 4px; }
  .color-trigger [data-color-label] { display: none; }
}
@container (max-width: 560px) {
  .workbench { grid-template-columns: minmax(0, 1fr); grid-template-rows: 62px minmax(210px, 1fr) 160px 76px 20px; min-height: 620px; border-radius: var(--r-md); }
  .toolbar { grid-column: 1; grid-row: 1; grid-template-columns: auto minmax(0, 1fr) auto; padding: 0 12px; gap: 8px; }
  .image-info { display: none; }
  .open-button, .revert-button { width: 36px; height: 36px; }
  .revert-button { padding: 7px; }
  .file-tools { gap: 4px; }
  .view-tools { gap: 8px; justify-self: center; }
  .segmented { height: 38px; }
  .segmented button { width: 30px; padding: 6px; }
  .segmented button svg { width: 18px; height: 18px; }
  .zoom-tools select { width: 52px; font-size: var(--fs-sm); }
  .done-button { height: 38px; min-width: 58px; padding: 0 12px; font-size: var(--fs-md); }
  /* The toolbar has no spare width here; extend tap targets to 44px tall instead. */
  .toolbar button { position: relative; }
  .toolbar button::after { content: ''; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
  .stage { grid-column: 1; grid-row: 2; margin: 0 8px; }
  .tool-dock { grid-column: 1; grid-row: 3; padding: 8px 12px; }
  .tool-rail { grid-column: 1; grid-row: 4; flex-direction: row; justify-content: center; gap: 6px; padding: 4px 12px; }
  /* Five tools share the bar: each takes an equal share up to 76px, so all fit from 320px. */
  .tool-rail button { flex: 1 1 0; width: auto; min-width: 0; max-width: 76px; height: 64px; gap: 4px; padding: 8px 0; font-size: var(--fs-xs); }
  .filter-panel { flex-direction: column; gap: 8px; }
  .strength-card { flex: none; width: 88%; }
  .filter-looks { max-width: 100%; }
  .tool-rail svg { width: 24px; height: 24px; }
  .status-bar { grid-column: 1; grid-row: 5; padding: 0 16px 4px; }
  .tune-tabs { gap: 0; }
  .tune-tabs button { height: var(--h-sm); padding: 0 12px; font-size: var(--fs-sm); }
  .adjustment-slider { width: 88%; }
  .geometry-tools { gap: 0; }
  .geometry-tools > button { padding: 6px; min-height: var(--h-sm); }
  .geometry-tools > .pill-button { padding: 0 12px; font-size: var(--fs-xs); }
  .divider { margin: 0 4px; }
  .crop-controls { flex-direction: column; gap: 8px; align-items: center; }
  .crop-fields input { width: 60px; }
  .size-fields { gap: 8px; flex-wrap: wrap; justify-content: center; }
  .size-fields input[type="number"] { width: 76px; }
  .annotation-panel { gap: 8px; }
  .annotation-controls label, .color-control { gap: 4px; }
  /* Leave room for selected-object controls on small screens. */
  .annotation-panel:has(.annotation-controls:not([hidden])) .annotation-hint { display: none; }
  .add-tools { gap: 4px; }
  .add-tools button { height: var(--h-sm); font-size: var(--fs-xs); padding: 0 8px; gap: 4px; }
}
@container (max-width: 360px) {
  .toolbar { padding: 0 8px; gap: 4px; }
  .open-button, .revert-button { width: 32px; height: 32px; }
  .revert-button { padding: 5px; }
  .view-tools { gap: 4px; }
  .segmented button { width: 24px; }
  .zoom-tools select { width: 46px; }
}
`;
