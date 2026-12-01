export const styles = `
:host { display: block; min-width: 0; height: 100%; container-type: inline-size; }
*, *::before, *::after { box-sizing: border-box; }
/* Design values are internal: declared on .workbench so host pages cannot restyle the editor through them. */
.workbench {
  --bg: #202222; --raised: #292d2d; --overlay: #2e3131; --hover: #303333; --selected: #3a3e3e;
  --line-faint: #2e3232; --line: #383c3c; --line-strong: #484e4e; --line-selected: #5f6565;
  --text-strong: #f2f4f3; --text: #dde1e0; --text-muted: #a9b0af; --text-faint: #8d9393;
  --accent: #ffdf49; --accent-hover: #ffe76e; --on-accent: #151613;
  --on: #7ccfb7; --on-fill: #2f453c; --on-text: #e7fff5;
  --danger: #f3a293; --danger-fill: #4b3034; --danger-text: #ffa9ad;
  --r-sm: 6px; --r-md: 10px; --r-lg: 14px; --r-pill: 999px;
  --fs-xs: 11px; --fs-sm: 12px; --fs-md: 13px; --fs-lg: 15px; --fs-xl: 19px;
  --h-sm: 32px; --h-md: 36px; --h-lg: 40px;
  --icon-stroke: 1.75;
  --shadow-sm: 0 2px 8px #0005; --shadow-pop: 0 16px 40px #0007, 0 2px 8px #0004;
  --checker: repeating-conic-gradient(#757b7b 0% 25%, #343939 0% 50%) 0 0 / 8px 8px;
  all: initial; box-sizing: border-box; color-scheme: dark; display: grid; grid-template-columns: 104px minmax(0, 1fr); grid-template-rows: 76px minmax(260px, 1fr) 108px 20px; width: 100%; height: 100%; min-height: 620px; background: var(--bg); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: var(--fs-md); line-height: 1.4; text-align: start; font-synthesis: none; -webkit-font-smoothing: antialiased;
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
.revert-button:hover:enabled { background: #464b4b; }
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
.done-button:active:enabled { background: #f2d03a; }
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
.inline-text::selection { background: #345ee866; color: transparent; }
.selection-delete { position: absolute; z-index: 1; width: var(--h-md); height: var(--h-md); padding: 8px; border: 1px solid var(--line-strong); border-radius: var(--r-md); background: var(--overlay); color: var(--text-strong); box-shadow: var(--shadow-sm); }
.selection-delete svg { width: 18px; height: 18px; }
.selection-delete:hover:enabled { background: var(--danger-fill); color: var(--danger-text); }
.selection-overlay { overflow: hidden; pointer-events: none; touch-action: none; }
.selection-overlay[data-drawing-shape] { pointer-events: all; cursor: crosshair; }
/* Round only the crop shade: rounding the stage would clip clicks near its corners in Firefox. */
.crop-overlay { touch-action: none; border-radius: var(--r-md); overflow: hidden; }
[data-resize-corner], [data-line-endpoint] { cursor: crosshair; }
[data-crop-frame] { cursor: move; }
[data-crop-corner="nw"], [data-crop-corner="se"] { cursor: nwse-resize; }
[data-crop-corner="ne"], [data-crop-corner="sw"] { cursor: nesw-resize; }
.empty-preview { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: var(--text-faint); pointer-events: none; }
.empty-preview svg { width: 44px; height: 44px; stroke-width: 1.25; margin-bottom: 4px; }
.empty-preview strong { color: var(--text); font-size: var(--fs-xl); font-weight: 500; }
.empty-preview span { font-size: var(--fs-md); }
.tool-dock { grid-column: 2; grid-row: 3; display: grid; align-items: center; justify-items: center; min-width: 0; padding: 12px 24px 0 12px; }
.tool-dock > * { width: 100%; max-width: 860px; }
.finetune-panel { position: relative; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.tool-heading, .orientation-label, .adjustment-label, .adjustment-reset { display: none; }
.tune-controls { width: 100%; }
.adjustment-controls { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.adjustment-controls[data-selected="false"] { display: none; }
.adjustment-slider { display: grid; gap: 4px; width: min(480px, 76%); }
.adjustment-heading { grid-row: 2; display: flex; align-items: center; justify-content: center; }
.adjustment-readout { display: flex; align-items: center; gap: 4px; }
.adjustment-slider input { grid-row: 1; width: 100%; height: 24px; margin: 0; appearance: none; background: transparent; cursor: ew-resize; accent-color: var(--text-strong); }
.adjustment-slider input::-webkit-slider-runnable-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, #9aa4a2 var(--range-fill), #414a4b var(--range-fill)); }
.adjustment-slider input::-moz-range-track { height: 4px; border-radius: var(--r-pill); background: linear-gradient(to right, #9aa4a2 var(--range-fill), #414a4b var(--range-fill)); }
.adjustment-slider input::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-slider input::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: var(--text-strong); box-shadow: var(--shadow-sm); }
.adjustment-value { font-size: var(--fs-md); color: var(--text-muted); font-variant-numeric: tabular-nums; min-height: 18px; }
.tune-tabs { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.tune-tabs button { height: var(--h-md); padding: 0 16px; border-radius: var(--r-pill); font-size: var(--fs-md); }
.tune-tabs button[aria-pressed="true"] { background: var(--selected); border-color: var(--line-selected); color: var(--text-strong); }
.tune-tabs button[aria-pressed="true"]:disabled { opacity: 1; }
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
.crop-fields label, .size-fields > label:not(.aspect-lock) { display: grid; gap: 4px; color: var(--text-muted); font-size: var(--fs-xs); }
input[type="number"] { appearance: textfield; }
input[type="number"]::-webkit-inner-spin-button, input[type="number"]::-webkit-outer-spin-button { appearance: none; margin: 0; }
input[type="number"] { width: 72px; min-width: 0; height: var(--h-sm); padding: 0 8px; background: var(--raised); border: 1px solid var(--line-strong); border-radius: var(--r-sm); font-size: var(--fs-sm); color: var(--text); font-variant-numeric: tabular-nums; }
.annotation-panel { display: grid; grid-template-columns: minmax(0, 1fr); justify-content: center; row-gap: 8px; align-items: center; }
.add-tools { display: flex; gap: 8px; }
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
@container (min-width: 900px) {
  /* Tool tabs keep a row above the image so more tools fit; the panel title shares that row. */
  .workbench { --panel-w: clamp(280px, 23cqw, 320px); grid-template-columns: minmax(0, 1fr) var(--panel-w); grid-template-rows: 64px 64px minmax(184px, 1fr) 24px; }
  .toolbar { grid-template-columns: minmax(0, 1fr) auto var(--panel-w); gap: 0; padding: 0; border-bottom: 1px solid var(--line-faint); }
  .toolbar::after { content: ''; grid-column: 3; grid-row: 1; justify-self: start; align-self: stretch; width: 1px; background: var(--line-faint); }
  .file-tools { grid-column: 1; margin-left: 24px; padding-right: 16px; }
  .view-tools { grid-column: 2; margin-right: 24px; }
  .done-button { grid-column: 3; grid-row: 1; margin-right: 24px; }
  .workbench .tool-rail { grid-column: 1; grid-row: 2; flex-direction: row; justify-content: flex-end; gap: 4px; padding: 0 24px; border-bottom: 1px solid var(--line-faint); }
  .workbench .tool-rail button { width: 64px; height: 48px; gap: 4px; padding: 4px 0; border-color: transparent; font-size: var(--fs-xs); }
  .workbench .tool-rail button[aria-pressed="true"] { border-color: var(--line-selected); }
  .workbench .tool-rail svg { width: 20px; height: 20px; }
  .workbench .stage { grid-column: 1; grid-row: 3; margin: 24px 24px 0; }
  .workbench .tool-dock { grid-column: 2; grid-row: 2 / 5; display: block; min-height: 0; contain: size; overflow-y: auto; padding: 0; border-left: 1px solid var(--line-faint); background: transparent; scrollbar-width: thin; scrollbar-color: var(--line-strong) transparent; }
  .workbench .status-bar { grid-column: 1; grid-row: 4; }
  .tool-dock > [data-panel] { display: flex; flex-direction: column; align-items: stretch; gap: 24px; padding: 0 24px 24px; max-width: none; }
  .tool-heading { display: flex; align-items: center; flex: 0 0 64px; margin: 0 -24px; padding: 0 24px; border-bottom: 1px solid var(--line-faint); }
  .tool-heading h2 { margin: 0; font-size: var(--fs-lg); line-height: 1.3; font-weight: 600; color: var(--text-strong); }
  .tune-controls { display: grid; gap: 24px; }
  .adjustment-controls[data-selected] { display: flex; }
  .adjustment-slider { width: 100%; gap: 4px; }
  .adjustment-heading { grid-row: 1; justify-content: space-between; min-height: 28px; }
  .adjustment-label { display: block; color: var(--text); font-size: var(--fs-md); font-weight: 500; }
  .adjustment-value { display: inline-flex; align-items: center; justify-content: flex-end; min-width: 48px; min-height: 28px; color: var(--text-muted); font-size: var(--fs-sm); }
  .adjustment-reset { display: inline-flex; width: 28px; height: 28px; padding: 6px; border-radius: var(--r-sm); color: var(--text-muted); }
  .adjustment-reset svg { width: 16px; height: 16px; }
  .adjustment-slider input { grid-row: 2; }
  .geometry-tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .geometry-tools button { flex-direction: column; gap: 8px; min-height: 64px; padding: 8px; border-color: var(--line); font-size: var(--fs-xs); }
  .orientation-label { display: block; }
  .geometry-tools .divider { display: none; }
  .crop-controls { display: block; }
  .crop-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .crop-fields label, .size-fields > label:not(.aspect-lock) { gap: 8px; font-size: var(--fs-sm); }
  .crop-fields input, .size-fields input[type="number"] { width: 100%; height: var(--h-md); font-size: var(--fs-md); }
  .add-tools { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .add-tools button { flex-direction: column; height: auto; padding: 12px 4px; border-radius: var(--r-md); border-color: var(--line); font-size: var(--fs-xs); gap: 8px; }
  .add-tools button svg { width: 20px; height: 20px; }
  .text-controls { grid-template-columns: 64px minmax(0, 1fr); gap: 16px 12px; }
  .text-controls .text-content { grid-column: 1 / -1; }
  .annotation-controls input { height: var(--h-md); }
  .shape-controls, .shape-controls[data-kind="line"] { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .fill-controls { display: grid; grid-column: 1 / -1; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .annotation-controls .fill-toggle { min-height: var(--h-md); }
  .annotation-panel .tool-hint, .annotation-panel .annotation-hint { text-align: start; line-height: 1.6; }
  .output-size fieldset { flex-direction: column; align-items: stretch; gap: 16px; }
  .size-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .aspect-lock { grid-column: 1 / -1; }
  .resize-panel .tool-options { align-self: stretch; }
  .resize-panel .tool-menu { position: static; margin-top: 8px; min-width: 0; }
  .tune-tabs, .finetune-panel > .tool-options { display: none; }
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
  .tool-rail { grid-column: 1; grid-row: 4; flex-direction: row; justify-content: center; gap: 8px; padding: 4px 12px; }
  .tool-rail button { width: min(76px, 22%); height: 64px; gap: 4px; font-size: var(--fs-xs); }
  .tool-rail svg { width: 22px; height: 22px; }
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
