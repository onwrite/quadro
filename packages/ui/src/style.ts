export const styles = `:host { display: block; min-width: 0; container-type: inline-size; }
* { box-sizing: border-box; }
button, input, select { font: inherit; }
button, .button, select { -webkit-tap-highlight-color: transparent; }
button, .button { cursor: pointer; }
button { color: inherit; }
button:disabled, select:disabled { cursor: default; opacity: .4; }
button:focus-visible, select:focus-visible, canvas:focus-visible, a:focus-visible, .open-button:focus-within { outline: 3px solid #738cfc; outline-offset: 3px; }
.eyebrow { font-size: 10px; letter-spacing: 1.6px; font-weight: 650; color: #74816e; margin: 0 0 10px; }
.workbench { all: initial; display: block; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 14px; line-height: normal; color: #273a36; font-synthesis: none; text-align: start; background: #fff; border: 1px solid #dce0d6; border-radius: 12px; box-shadow: 0 12px 40px #24392b07; overflow: hidden; }
.toolbar { min-height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; gap: 16px; border-bottom: 1px solid #e3e6de; flex-wrap: wrap; }
.toolbar-group { display: flex; align-items: center; gap: 12px; }
.button, .quiet-button, .icon-button, .add-tools button, .delete-button { border-radius: 6px; font-size: 12px; font-weight: 550; padding: 10px 13px; background: white; border: 1px solid #dce1d6; min-height: 38px; }
.button { display: inline-flex; align-items: center; gap: 18px; }
.open-button { position: relative; background: #f5f7f1; overflow: hidden; }
.open-button input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.quiet-button { border-color: transparent; color: #7a8378; }
.icon-button { border: none; padding-inline: 5px; display: flex; align-items: center; gap: 7px; }
.export-button { background: #324f3e; color: white; border-color: #324f3e; }
button:hover:enabled, .open-button:hover { filter: brightness(.96); }
.toolbar-divider { width: 1px; height: 23px; background: #e1e4dc; margin: 0 4px; }
.workspace { display: grid; grid-template-columns: minmax(0, 1fr) 245px; }
.preview-column { min-width: 0; }
.image-tools { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; padding: 10px 14px; background: #fbfcf8; border-bottom: 1px solid #e3e6de; }
.image-tools button { display: flex; align-items: center; justify-content: center; gap: 7px; background: white; border: 1px solid #dce1d6; border-radius: 5px; padding: 8px 10px; min-height: 34px; font-size: 11px; }
.image-tools button span { font-size: 16px; line-height: 1; }
.stage { height: clamp(320px, 52vh, 660px); position: relative; overflow: hidden; background-color: #e9ebe5; background-image: radial-gradient(#bbc2b7 0.7px, transparent 0.7px); background-size: 12px 12px; }
.stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: crosshair; }
.selection-overlay { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: hidden; pointer-events: none; touch-action: none; }
[data-resize-corner] { cursor: crosshair; }
.crop-controls { display: flex; align-items: end; flex-wrap: wrap; justify-content: space-between; gap: 12px; padding: 12px 16px; background: #f3f6ee; border-bottom: 1px solid #dce1d6; }
.crop-fields { display: flex; gap: 8px; }
.crop-fields label { display: grid; gap: 5px; font-size: 10px; color: #61735a; }
.crop-fields input { width: 64px; min-width: 0; padding: 6px; font-size: 12px; color: #273a36; border: 1px solid #d1d9c9; border-radius: 5px; }
.crop-fields input:focus-visible { outline: 2px solid #738cfc; outline-offset: 2px; }
.crop-actions { display: flex; gap: 8px; }
.adjustment-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; background: #f3f6ee; border-bottom: 1px solid #dce1d6; }
.adjustment-slider { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 230px; font-size: 11px; }
.adjustment-slider input { flex: 1; min-width: 100px; accent-color: #324f3e; }
.adjustment-slider span { min-width: 34px; text-align: right; font-variant-numeric: tabular-nums; }
.adjustment-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.crop-overlay { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
[data-crop-frame] { cursor: move; }
[data-crop-corner="nw"], [data-crop-corner="se"] { cursor: nwse-resize; }
[data-crop-corner="ne"], [data-crop-corner="sw"] { cursor: nesw-resize; }
.empty-preview { position: absolute; inset: 0; display: grid; place-items: center; color: #667461; font-size: 13px; pointer-events: none; }
[hidden] { display: none !important; }
.preview-footer { height: 53px; padding: 0 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid #e3e6de; font-size: 11px; color: #7c8578; }
[data-image-info] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.zoom-label { display: flex; align-items: center; gap: 9px; }
.zoom-label select { border: 1px solid #dfe4d8; background: #fff; border-radius: 5px; padding: 5px; color: #4e5e49; font-size: 11px; }
.output-size { padding: 14px 20px; border-top: 1px solid #e3e6de; background: #fbfcf8; }
.output-size fieldset { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; border: 0; margin: 0; padding: 0; min-width: 0; }
.output-size legend { font-size: 11px; font-weight: 600; padding: 0; margin-bottom: 10px; }
.output-size legend span { font-weight: 400; color: #7c8578; margin-left: 5px; }
.size-fields { display: flex; align-items: end; flex-wrap: wrap; gap: 10px; }
.size-fields label { display: grid; gap: 5px; font-size: 10px; color: #61735a; }
.size-fields input[type="number"] { width: 78px; min-width: 0; padding: 6px; font-size: 12px; color: #273a36; border: 1px solid #d1d9c9; border-radius: 5px; }
.size-fields input:focus-visible { outline: 2px solid #738cfc; outline-offset: 2px; }
.size-fields .aspect-lock { display: flex; align-items: center; gap: 5px; min-height: 30px; font-size: 11px; }
.aspect-lock input { accent-color: #324f3e; margin: 0; }
.size-actions { display: flex; gap: 8px; }
.output-size fieldset:disabled .size-fields { opacity: .4; }
.sidebar { padding: 27px 20px 20px; border-left: 1px solid #e3e6de; display: flex; flex-direction: column; }
h2 { font-size: 17px; letter-spacing: -.35px; font-weight: 600; margin: 0 0 8px; }
.tool-hint { font-size: 11px; line-height: 1.7; color: #7a8475; margin: 0 0 22px; }
.add-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.add-tools button { display: flex; flex-direction: column; align-items: center; gap: 7px; background: #fbfcf8; padding: 14px 6px 11px; font-size: 11px; }
.add-tools button span { font-size: 24px; color: #526b4a; height: 26px; }
.scene-heading { display: flex; align-items: center; justify-content: space-between; margin: 28px 0 12px; font-size: 11px; color: #6d7b64; }
.scene-heading span { background: #f0f3eb; border-radius: 4px; min-width: 20px; padding: 2px 5px; text-align: center; font-size: 10px; }
[data-annotations] { width: 100%; border: 1px solid #e2e6dc; background: #fbfcf9; border-radius: 6px; font-size: 12px; color: #40563a; padding: 5px; height: 132px; }
[data-annotations] option { padding: 8px; border-radius: 4px; }
.scene-empty { font-size: 11px; text-align: center; color: #929b8a; line-height: 1.7; margin: -96px 8px 58px; pointer-events: none; }
.delete-button { margin-top: 10px; background: transparent; color: #88665b; font-size: 11px; border-color: #ece6e2; }
.tip { display: flex; align-items: start; gap: 8px; padding-top: 26px; margin-top: auto; color: #8c957f; }
.tip p { font-size: 10px; line-height: 1.7; margin: 0; }
.status-bar { display: flex; justify-content: space-between; gap: 14px; padding: 12px 20px; background: #fafbf7; border-top: 1px solid #e3e6de; color: #859079; font-size: 10px; }
.status-bar p { margin: 0; }
.status-bar [data-kind="error"] { color: #ad4334; }
@container (max-width: 760px) {
  .toolbar { padding: 12px; gap: 12px; }
  .toolbar-group { gap: 8px; }
  .quiet-button { font-size: 11px; padding-inline: 5px; }
  .icon-button span:last-child { display: none; }
  .workspace { grid-template-columns: minmax(0, 1fr); }
  .image-tools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stage { height: 340px; }
  .sidebar { border-left: 0; border-top: 1px solid #e3e6de; padding: 20px; }
  .add-tools { grid-template-columns: 1fr 1fr; }
  .add-tools button { flex-direction: row; justify-content: center; }
  .tip { display: none; }
  .scene-heading { margin-top: 20px; }
  [data-annotations] { height: 106px; }
  .scene-empty { margin-top: -80px; margin-bottom: 42px; }
  .status-bar { flex-direction: column; gap: 6px; }
}`;
