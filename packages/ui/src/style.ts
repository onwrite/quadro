export const styles = `
:host { display: block; min-width: 0; height: 100%; container-type: inline-size; }
*, *::before, *::after { box-sizing: border-box; }
.workbench { all: initial; box-sizing: border-box; color-scheme: dark; display: grid; grid-template-columns: 104px minmax(0, 1fr); grid-template-rows: 76px minmax(260px, 1fr) 108px 20px; width: 100%; height: 100%; min-height: 620px; background: #202222; border: 1px solid #383a3a; border-radius: 12px; overflow: hidden; color: #dedfdf; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 14px; line-height: 1.4; text-align: start; font-synthesis: none; }
button, input, select { font: inherit; color: inherit; }
button, select { -webkit-tap-highlight-color: transparent; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: transparent; border: 1px solid transparent; cursor: pointer; border-radius: 8px; padding: 8px 12px; white-space: nowrap; }
button svg, .open-button svg { width: 21px; height: 21px; stroke-width: 1.8; flex: 0 0 auto; }
button:hover:enabled { background: #303232; color: #fff; }
button:disabled, select:disabled, input:disabled { opacity: .38; cursor: default; }
button:focus-visible, input:focus-visible, select:focus-visible, canvas:focus-visible, .open-button:focus-within { outline: 2px solid #ffe04b; outline-offset: 4px; }
[hidden] { display: none !important; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.toolbar { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; padding: 0 24px; gap: 16px; }
.file-tools { display: flex; align-items: center; min-width: 0; gap: 13px; }
.open-button { display: flex; align-items: center; justify-content: center; position: relative; width: 40px; height: 40px; border: 1px solid #373a3a; border-radius: 50%; overflow: hidden; flex: 0 0 auto; cursor: pointer; }
.open-button:hover { background: #303232; }
.open-button input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.revert-button { flex: 0 0 auto; width: 40px; height: 40px; padding: 9px; border: 1px solid #4d5353; border-radius: 50%; background: #353939; color: #e6ebea; }
.revert-button:hover:enabled { background: #444a49; }
.revert-button[data-unchanged] { opacity: .38; }
.image-info { color: #858989; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.view-tools { display: flex; gap: 12px; align-items: center; }
.segmented { display: flex; height: 38px; border: 1px solid #363939; border-radius: 22px; }
.segmented button { width: 43px; border-radius: 0; padding: 8px; }
.segmented > * + * { border-left: 1px solid #363939; }
.segmented > :first-child { border-radius: 22px 0 0 22px; }
.segmented > :last-child { border-radius: 0 22px 22px 0; }
.zoom-tools select { width: 68px; appearance: none; text-align: center; background: transparent; border: 0; border-left: 1px solid #363939; cursor: pointer; padding: 0 5px; font-variant-numeric: tabular-nums; }
.zoom-tools select option { background: #252828; }
.done-button { justify-self: end; background: #ffdf49; color: #151613; border-radius: 24px; padding: 9px 23px; min-width: 80px; font-size: 15px; font-weight: 600; }
.done-button:hover:enabled { background: #ffe76e; color: #151613; }
.tool-rail { grid-column: 1; grid-row: 2 / 4; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 12px 12px 12px 16px; }
.tool-rail button { flex: 0 0 auto; width: 76px; height: 80px; flex-direction: column; gap: 7px; padding: 9px 3px; border: 1px solid #343737; border-radius: 12px; font-size: 13px; }
.tool-rail svg { width: 26px; height: 26px; stroke-width: 1.65; }
.tool-rail button[aria-pressed="true"] { background: #393c3c; border-color: #646767; color: #fff; }
.stage { grid-column: 2; grid-row: 2; position: relative; min-width: 0; min-height: 0; overflow: hidden; margin: 0 20px 0 10px; }
.stage canvas, .selection-overlay, .crop-overlay { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stage canvas { cursor: crosshair; }
.inline-text-layer { position: absolute; inset: 0; pointer-events: none; }
.inline-text { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: auto; appearance: none; box-sizing: content-box; min-width: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: transparent; -webkit-text-fill-color: transparent; caret-color: white; font-family: sans-serif; font-weight: 400; letter-spacing: normal; text-align: left; }
.inline-text:focus-visible { outline: none; }
.inline-text::selection { background: #345ee866; color: transparent; }
.selection-delete { position: absolute; z-index: 1; width: 36px; height: 36px; padding: 8px; border: 1px solid #5b626280; border-radius: 9px; background: #303434ee; color: #f1f4f3; box-shadow: 0 3px 12px #0004; }
.selection-delete svg { width: 18px; height: 18px; }
.selection-delete:hover:enabled { background: #4b3034; color: #ffa9ad; }
.selection-overlay { overflow: hidden; pointer-events: none; touch-action: none; }
.selection-overlay[data-drawing-shape] { pointer-events: all; cursor: crosshair; }
.crop-overlay { touch-action: none; }
[data-resize-corner], [data-line-endpoint] { cursor: crosshair; }
[data-crop-frame] { cursor: move; }
[data-crop-corner="nw"], [data-crop-corner="se"] { cursor: nwse-resize; }
[data-crop-corner="ne"], [data-crop-corner="sw"] { cursor: nesw-resize; }
.empty-preview { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; color: #8d9393; pointer-events: none; }
.empty-preview svg { width: 42px; height: 42px; stroke-width: 1.2; margin-bottom: 6px; }
.empty-preview strong { color: #d2d7d7; font-size: 18px; font-weight: 450; }
.empty-preview span { font-size: 13px; }
.tool-dock { grid-column: 2; grid-row: 3; display: grid; align-items: center; justify-items: center; min-width: 0; padding: 10px 26px 0 12px; }
.tool-dock > * { width: 100%; max-width: 860px; }
.finetune-panel { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.tool-heading, .orientation-label, .adjustment-label, .adjustment-reset { display: none; }
.tune-controls { width: 100%; }
.adjustment-controls { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.adjustment-controls[data-selected="false"] { display: none; }
.adjustment-slider { display: grid; gap: 4px; width: min(480px, 76%); }
.adjustment-heading { grid-row: 2; display: flex; align-items: center; justify-content: center; }
.adjustment-readout { display: flex; align-items: center; gap: 6px; }
.adjustment-slider input { grid-row: 1; width: 100%; height: 24px; margin: 0; appearance: none; background: transparent; cursor: ew-resize; accent-color: #f4f5f0; }
.adjustment-slider input::-webkit-slider-runnable-track { height: 4px; border-radius: 4px; background: linear-gradient(to right, #9aa4a2 var(--range-fill), #414a4b var(--range-fill)); }
.adjustment-slider input::-moz-range-track { height: 4px; border-radius: 4px; background: linear-gradient(to right, #9aa4a2 var(--range-fill), #414a4b var(--range-fill)); }
.adjustment-slider input::-webkit-slider-thumb { appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: #f4f5f0; box-shadow: 0 1px 4px #0006; }
.adjustment-slider input::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #f4f5f0; box-shadow: 0 1px 4px #0006; }
.adjustment-value { font-size: 13px; color: #a8aeae; font-variant-numeric: tabular-nums; min-height: 18px; }
.tune-tabs { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; }
.tune-tabs button { padding: 7px 15px; border-radius: 20px; font-size: 14px; }
.tune-tabs button[aria-pressed="true"] { background: #414444; border-color: #555959; color: white; }
.tune-tabs button[aria-pressed="true"]:disabled { opacity: 1; }
.subtle-button { color: #a6adad; font-size: 12px; }
.geometry-tools { display: flex; justify-content: center; align-items: center; gap: 6px; }
.geometry-tools > button { min-height: 38px; }
.divider { width: 1px; height: 22px; background: #3b4040; margin: 0 9px; }
.pill-button { border-color: #404545; border-radius: 22px; font-size: 13px; padding: 8px 15px; }
.pill-button[aria-pressed="true"] { background: #35483f; border-color: #7ccfb7; color: #e7fff5; }
.tool-options { position: relative; font-size: 11px; color: #a6adad; }
.tool-options summary { display: inline-flex; align-items: center; gap: 7px; list-style: none; cursor: pointer; padding: 5px 11px 5px 12px; border: 1px solid #404545; border-radius: 16px; }
.tool-options summary::-webkit-details-marker { display: none; }
/* A chevron replaces the native disclosure triangle; it flips while open. */
.tool-options summary::after { content: ''; width: 5px; height: 5px; margin-top: -3px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.tool-options[open] > summary::after { margin-top: 3px; transform: rotate(-135deg); }
.tool-options summary:hover, .tool-options[open] > summary { background: #303232; color: #fff; }
.tool-options summary:focus-visible { outline: 2px solid #ffe04b; outline-offset: 3px; }
.finetune-panel > .tool-options { position: absolute; right: 0; bottom: 0; }
.tool-menu { position: absolute; bottom: calc(100% + 6px); right: 0; z-index: 2; min-width: 155px; padding: 5px; border: 1px solid #454b4b; border-radius: 9px; background: #292d2d; box-shadow: 0 5px 20px #0005; }
.tool-menu button { width: 100%; justify-content: start; font-size: 12px; padding: 8px 10px; }
.crop-panel { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.crop-controls { display: flex; align-items: end; justify-content: center; gap: 14px; }
.crop-fields { display: flex; gap: 8px; }
.crop-fields label, .size-fields > label:not(.aspect-lock) { display: grid; gap: 4px; color: #a2aaaa; font-size: 11px; }
input[type="number"] { width: 72px; min-width: 0; padding: 5px 7px; background: #292d2d; border: 1px solid #454b4b; border-radius: 6px; font-size: 12px; color: #e1e5e5; }
.annotation-panel { display: grid; grid-template-columns: minmax(0, 1fr); justify-content: center; row-gap: 9px; align-items: center; }
.add-tools { display: flex; gap: 9px; }
.annotation-controls { grid-column: 1 / -1; display: grid; align-items: end; gap: 10px; width: 100%; min-width: 0; margin: 0; padding: 0; border: 0; }
.annotation-controls label { display: grid; gap: 6px; min-width: 0; font-size: 11px; color: #aab6b3; }
.annotation-controls input { width: 100%; min-width: 0; height: 32px; padding: 5px 7px; background: #292d2d; border: 1px solid #454b4b; border-radius: 6px; color: #e1e5e5; font-size: 13px; }
.text-controls { grid-template-columns: minmax(80px, 1fr) 60px 110px; }
.shape-controls, .shape-controls[data-kind="line"] { grid-template-columns: minmax(110px, 1fr) minmax(110px, 1fr); }
.shape-controls .custom-width { grid-column: 1 / -1; order: 1; }
.fill-controls { display: contents; }
.annotation-controls .fill-toggle { display: flex; align-items: center; align-self: end; gap: 6px; min-height: 32px; white-space: nowrap; }
.fill-toggle input[type="checkbox"] { width: 14px; height: 14px; padding: 0; margin: 0; accent-color: #7ccfb7; }
.width-control select { width: 100%; min-width: 0; height: 36px; padding: 5px 10px; border: 1px solid #454b4b; border-radius: 20px; background: #292d2d; color: #e1e5e5; font-size: 12px; }
.color-control { display: grid; min-width: 0; gap: 6px; }
.color-label { color: #aab6b3; font-size: 11px; }
.color-trigger { width: 100%; height: 36px; padding: 4px 9px 4px 5px; gap: 7px; justify-content: flex-start; border: 1px solid #454b4b; border-radius: 20px; color: #e1e5e5; font-size: 10px; font-variant-numeric: tabular-nums; }
.color-chip, .transparent-swatch { background: repeating-conic-gradient(#757b7b 0% 25%, #343939 0% 50%) 0 0 / 8px 8px; }
.color-chip { position: relative; flex: 0 0 24px; width: 24px; height: 24px; border: 2px solid #f4f5f0; border-radius: 50%; overflow: hidden; }
.color-chip::after { content: ''; position: absolute; inset: 0; background: var(--picked-color); }
/* The solid color in one corner keeps a translucent choice from reading as transparent. */
.color-chip::before { content: ''; position: absolute; inset: 0; z-index: 1; background: var(--opaque-color, transparent); clip-path: polygon(0 0, 100% 0, 0 100%); }
.color-popover { position: fixed; inset: auto; margin: 0; width: min(304px, calc(100vw - 24px)); max-height: calc(100vh - 16px); padding: 0; overflow: auto; color: #e1e5e5; color-scheme: dark; background: #303333; border: 1px solid #505555; border-radius: 16px; box-shadow: 0 16px 50px #0008, 0 2px 8px #0005; font: inherit; }
.color-field { position: relative; height: 156px; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), var(--pure-hue, red); touch-action: none; cursor: crosshair; }
.color-field:focus-within { outline: 2px solid #ffe04b; outline-offset: -3px; }
.color-field .sr-only { width: 1px; height: 1px; }
.color-handle { position: absolute; width: 18px; height: 18px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 1px 5px #0008; transform: translate(-50%, -50%); pointer-events: none; }
.color-popover-body { display: grid; gap: 12px; padding: 16px; }
.color-popover .color-slider-label { display: grid; grid-template-columns: 1fr auto; gap: 5px; color: #b8c1bf; font-size: 11px; }
.color-range { --thumb-color: #f5f5f2; }
.color-popover input.color-range { grid-column: 1 / -1; appearance: none; width: 100%; height: 24px; padding: 0; border: 0; background: transparent; cursor: ew-resize; touch-action: none; }
.color-range::-webkit-slider-runnable-track { height: 9px; border-radius: 6px; background: var(--track); }
.color-range::-moz-range-track { height: 9px; border-radius: 6px; background: var(--track); }
.color-range::-webkit-slider-thumb { appearance: none; width: 19px; height: 19px; margin-top: -5px; border: 2px solid white; border-radius: 50%; background: var(--thumb-color); box-shadow: 0 1px 5px #0006; }
.color-range::-moz-range-thumb { width: 15px; height: 15px; border: 2px solid white; border-radius: 50%; background: var(--thumb-color); box-shadow: 0 1px 5px #0006; }
.hue-range { --track: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.alpha-range { --track: linear-gradient(to right, transparent, var(--opaque-color)), repeating-conic-gradient(#e5e7e6 0% 25%, #9b9f9e 0% 50%) 0 0 / 8px 8px; }
.color-popover .color-hex-label { display: flex; align-items: center; gap: 12px; font-size: 11px; }
.color-popover .color-hex-label input { width: 110px; height: 32px; margin-left: auto; font-size: 12px; font-variant-numeric: tabular-nums; text-transform: uppercase; }
.palette-label { margin: 2px 0 -4px; color: #adb7b4; font-size: 12px; }
.color-palette { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 6px; }
.color-palette button { aspect-ratio: 1; min-width: 0; padding: 0; border: 1px solid #fff3; border-radius: 5px; background-color: var(--swatch); }
.color-palette button[aria-pressed="true"] { outline: 2px solid #fff; outline-offset: 2px; }
.color-palette button:hover:enabled { background-color: var(--swatch); transform: scale(1.08); }
.tool-hint, .annotation-hint { grid-column: 1 / -1; margin: 0; text-align: center; color: #8d9393; font-size: 11px; }
.annotation-hint { color: #9ba3a3; }
.count { display: none; }
.output-size fieldset { display: flex; align-items: end; justify-content: center; flex-wrap: wrap; gap: 22px; border: 0; padding: 0; margin: 0; min-width: 0; }
.size-fields { display: flex; align-items: end; gap: 13px; }
.size-fields input[type="number"] { width: 88px; }
.aspect-lock { display: flex; align-items: center; align-self: end; gap: 6px; min-height: 30px; font-size: 11px; color: #b2baba; }
.aspect-lock input { accent-color: #7ccfb7; }
.status-bar { grid-column: 2; grid-row: 4; display: flex; align-items: center; justify-content: flex-end; min-width: 0; padding: 0 26px 6px 12px; color: #8d9393; font-size: 11px; }
.status-bar p { margin: 0 auto 0 0; }
.status-bar [data-kind="info"], .status-bar p:not([data-kind]) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.status-bar [data-kind="error"] { color: #f3a293; }
.keyboard-hint { display: none; }
@container (width > 560px) {
  /* Escape only matters while a drawing tool is armed or text is typed on the image. */
  .workbench:has(.add-tools [aria-pressed="true"], .inline-text-layer:not([hidden])) .keyboard-hint { display: inline; }
}
@container (min-width: 900px) {
  .workbench { grid-template-columns: minmax(0, 1fr) clamp(280px, 23cqw, 320px); grid-template-rows: 76px 76px minmax(184px, 1fr) 24px; }
  .workbench .tool-rail { grid-column: 1; grid-row: 2; flex-direction: row; justify-content: flex-end; gap: 6px; padding: 0 24px; border-bottom: 1px solid #383e3e80; }
  .workbench .tool-rail button { width: 64px; height: 56px; gap: 5px; padding: 6px 1px; border-radius: 9px; font-size: 11px; }
  .workbench .tool-rail svg { width: 20px; height: 20px; }
  .workbench .stage { grid-column: 1; grid-row: 3; margin: 20px 24px 24px; }
  .workbench .tool-dock { grid-column: 2; grid-row: 2 / 5; display: block; min-height: 0; contain: size; overflow-y: auto; padding: 0; border-left: 1px solid #383e3e80; background: transparent; }
  .workbench .status-bar { grid-column: 1; grid-row: 4; }
  .tool-dock > [data-panel] { display: flex; flex-direction: column; align-items: stretch; gap: 24px; padding: 0 24px 24px; max-width: none; }
  .tool-heading { display: flex; align-items: center; gap: 12px; flex: 0 0 76px; margin: 0 -24px; padding: 0 24px; border-bottom: 1px solid #383e3e80; }
  .tool-heading p { margin: 0 0 3px; font-size: 11px; font-weight: 500; color: #94a0a2; }
  .tool-heading h2 { margin: 0; font-size: 19px; line-height: 1.3; font-weight: 550; letter-spacing: -.3px; color: #edf1ef; }
  .tool-symbol { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border: 1px solid #425951; border-radius: 12px; background: #2c3d36; color: #9ed5b9; }
  .tool-symbol svg { width: 23px; height: 23px; stroke-width: 1.6; }
  .tune-controls { display: grid; gap: 25px; }
  .adjustment-controls[data-selected] { display: flex; }
  .adjustment-slider { width: 100%; gap: 10px; }
  .adjustment-heading { grid-row: 1; justify-content: space-between; min-height: 30px; }
  .adjustment-label { display: block; color: #e0e6e4; font-size: 13px; font-weight: 500; }
  .adjustment-value { display: inline-flex; align-items: center; justify-content: flex-end; min-width: 46px; min-height: 26px; color: #c5cecb; font-size: 12px; }
  .adjustment-reset { display: inline-flex; width: 26px; height: 26px; padding: 5px; border-radius: 6px; color: #9eaaa8; }
  .adjustment-reset svg { width: 15px; height: 15px; }
  .adjustment-slider input { grid-row: 2; }
  .crop-panel .tool-symbol { background: #3c3429; border-color: #5b4c36; color: #efbd7f; }
  .annotation-panel .tool-symbol { background: #343046; border-color: #514967; color: #afa5ee; }
  .resize-panel .tool-symbol { background: #2c3644; border-color: #42556e; color: #89baf2; }
  .geometry-tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .geometry-tools button { flex-direction: column; gap: 6px; min-height: 66px; padding: 8px 6px; border-color: #3b4343; border-radius: 9px; font-size: 11px; }
  .orientation-label { display: block; }
  .geometry-tools .divider { display: none; }
  .crop-controls { display: block; }
  .crop-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .crop-fields label, .size-fields > label:not(.aspect-lock) { gap: 7px; font-size: 12px; }
  .crop-fields input, .size-fields input[type="number"] { width: 100%; min-height: 36px; font-size: 13px; }
  .add-tools { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .add-tools button { flex-direction: column; padding: 10px 3px; border-radius: 9px; font-size: 11px; gap: 6px; }
  .add-tools button svg { width: 19px; height: 19px; }
  .text-controls { grid-template-columns: 64px minmax(0, 1fr); gap: 16px 12px; }
  .text-controls .text-content { grid-column: 1 / -1; }
  .annotation-controls input { height: 36px; }
  .shape-controls, .shape-controls[data-kind="line"] { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .fill-controls { display: grid; grid-column: 1 / -1; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .annotation-controls .fill-toggle { min-height: 36px; }
  .fill-toggle input[type="checkbox"] { height: 14px; }
  .annotation-panel .tool-hint, .annotation-panel .annotation-hint { text-align: start; line-height: 1.6; }
  .output-size fieldset { flex-direction: column; align-items: stretch; gap: 18px; }
  .size-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; }
  .aspect-lock { grid-column: 1 / -1; }
  .resize-panel .tool-options { align-self: stretch; }
  .resize-panel .tool-menu { position: static; margin-top: 8px; min-width: 0; }
  .tune-tabs, .finetune-panel > .tool-options { display: none; }
}
@container (max-width: 800px) {
  .workbench { grid-template-columns: 80px minmax(0, 1fr); grid-template-rows: 76px minmax(260px, 1fr) 144px 20px; }
  .tool-rail { padding-left: 9px; padding-right: 3px; }
  .tool-rail button { width: 62px; height: 70px; font-size: 11px; }
  .toolbar { padding: 0 16px; }
  .image-info { display: none; }
  .stage { margin-right: 12px; margin-left: 4px; }
  .tool-dock { padding-right: 16px; }
  .finetune-panel > .tool-options { position: relative; align-self: center; }
  .crop-controls { flex-direction: column; gap: 8px; align-items: center; }
  .annotation-panel { column-gap: 12px; grid-template-columns: 1fr; justify-items: center; }
  .output-size fieldset { gap: 10px; }
}
@container (max-width: 899px) {
  .tool-dock:has(.annotation-panel:not([hidden])) { overflow-y: auto; align-items: start; }
  .shape-controls { grid-template-columns: minmax(90px, 1.5fr) minmax(42px, 1fr) auto minmax(42px, 1fr); }
  .shape-controls[data-kind="line"] { grid-template-columns: minmax(110px, 1fr) 64px; }
  .color-trigger { justify-content: center; padding: 4px; }
  .color-trigger [data-color-label] { display: none; }
  .annotation-controls .fill-toggle { font-size: 10px; }
}
@container (max-width: 560px) {
  .workbench { grid-template-columns: minmax(0, 1fr); grid-template-rows: 62px minmax(210px, 1fr) 160px 76px 20px; min-height: 620px; border-radius: 10px; }
  .toolbar { grid-column: 1; grid-row: 1; grid-template-columns: auto minmax(0, 1fr) auto; padding: 0 12px; gap: 8px; }
  .image-info { display: none; }
  .open-button { width: 34px; height: 34px; }
  .file-tools { gap: 6px; }
  .revert-button { width: 34px; height: 34px; padding: 7px; }
  .view-tools { gap: 7px; justify-self: center; }
  .segmented { height: 38px; }
  .segmented button { width: 30px; padding: 6px; }
  .segmented button svg { width: 17px; height: 17px; }
  .zoom-tools select { width: 52px; font-size: 12px; }
  .done-button { min-width: 58px; padding: 9px 12px; font-size: 13px; }
  /* The toolbar has no spare width here; extend tap targets to 44px tall instead. */
  .toolbar button { position: relative; }
  .toolbar button::after { content: ''; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
  .stage { grid-column: 1; grid-row: 2; margin: 0 8px; }
  .tool-dock { grid-column: 1; grid-row: 3; padding: 8px 12px; }
  .tool-rail { grid-column: 1; grid-row: 4; flex-direction: row; justify-content: center; gap: 8px; padding: 3px 10px; }
  .tool-rail button { width: min(74px, 22%); height: 62px; gap: 4px; font-size: 11px; border-radius: 10px; }
  .tool-rail svg { width: 22px; height: 22px; }
  .status-bar { grid-column: 1; grid-row: 5; padding: 0 14px 4px; }
  .tune-tabs { gap: 2px; }
  .tune-tabs button { padding: 7px 11px; font-size: 12px; }
  .adjustment-slider { width: 88%; }
  .geometry-tools { gap: 2px; }
  .geometry-tools > button { padding: 6px; min-height: 32px; }
  .geometry-tools > .pill-button { padding: 6px 10px; font-size: 11px; }
  .divider { margin: 0 4px; }
  .crop-controls { flex-direction: column; gap: 8px; align-items: center; }
  .crop-fields label { font-size: 10px; }
  .crop-fields input { width: 60px; }
  .size-fields { gap: 9px; flex-wrap: wrap; justify-content: center; }
  .size-fields input[type="number"] { width: 76px; }
  .aspect-lock { font-size: 10px; }
  .annotation-panel { gap: 8px; }
  /* Leave room for selected-object controls on small screens. */
  .annotation-panel:has(.annotation-controls:not([hidden])) .annotation-hint { display: none; }
  .add-tools { gap: 5px; }
  .add-tools button { font-size: 11px; padding: 6px 9px; gap: 5px; }
}
@container (max-width: 360px) {
  .toolbar { padding: 0 8px; gap: 4px; }
  .file-tools { gap: 4px; }
  .open-button, .revert-button { width: 32px; height: 32px; }
  .revert-button { padding: 5px; }
  .view-tools { gap: 4px; }
  .segmented button { width: 24px; }
  .zoom-tools select { width: 46px; }
}
`;
