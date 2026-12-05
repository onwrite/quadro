import { icon } from './icons.js';
import { colorPicker } from './color-picker.js';
import { imageFilterNames } from '@onwrite/quadro-core';
import type { ImageFilterName } from '@onwrite/quadro-core';

type Look = 'original' | ImageFilterName;

// Typed by look, so a filter added to the core without a label fails the typecheck.
const lookLabels: Record<Look, string> = {
  original: 'Original', vivid: 'Vivid', warm: 'Warm', cool: 'Cool', fade: 'Fade', film: 'Film', mono: 'Mono', noir: 'Noir', dramatic: 'Dramatic',
};

// Thumbnails are drawn at twice their 64 × 44 CSS size for sharp high-density screens.
function lookItem(look: Look): string {
  return `<button data-look="${look}" class="look-item" type="button" aria-pressed="${look === 'original'}" disabled><canvas data-look-thumb class="look-thumb" width="128" height="88" aria-hidden="true"></canvas><span>${lookLabels[look]}</span></button>`;
}

const looks: readonly Look[] = ['original', ...imageFilterNames];

function adjustment(key: string, label: string): string {
  return `<div data-${key}-controls id="${key}-controls" class="adjustment-controls" data-selected="false" role="group" aria-label="${label} adjustment">
    <div class="adjustment-slider">
      <div class="adjustment-heading"><label class="adjustment-label" for="${key}-slider">${label}</label><div class="adjustment-readout"><span data-${key}-value class="adjustment-value">0</span><button data-reset-${key} class="adjustment-reset" type="button" aria-label="Reset ${key}" title="Reset ${key}" disabled>${icon('rotate-2')}</button></div></div>
      <input data-${key}-slider id="${key}-slider" aria-label="${label}" type="range" min="${key === 'exposure' ? '-200' : '0'}" max="200" step="1" value="${key === 'exposure' ? '0' : '100'}" />
    </div>
  </div>`;
}

export const view = `<section class="workbench" aria-label="Image editor">
  <header class="toolbar">
    <div class="file-tools">
      <label class="open-button" title="Open image">${icon('folder-open')}<span class="sr-only">Open image</span><input data-file aria-label="Open image" type="file" accept="image/*" /></label>
      <button data-revert class="revert-button" type="button" aria-label="Revert all changes" title="Revert" disabled>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7M12 7v5l3 2" />
        </svg>
      </button>
      <button data-compare class="compare-button" type="button" aria-label="Compare with original" title="Hold to compare original" disabled>${icon('eye')}</button>
      <span data-image-info class="image-info"><span data-image-name class="image-name">No image loaded</span><span data-image-dims class="image-dims"></span></span>
    </div>
    <div class="view-tools">
      <div class="segmented history-tools" role="group" aria-label="History"><button data-undo type="button" aria-label="Undo" title="Undo" disabled>${icon('arrow-back-up')}</button><button data-redo type="button" aria-label="Redo" title="Redo" disabled>${icon('arrow-forward-up')}</button></div>
      <div class="segmented zoom-tools" role="group" aria-label="Preview zoom"><button data-zoom-step="-1" type="button" aria-label="Zoom out" title="Zoom out" disabled>${icon('minus')}</button><select data-zoom aria-label="Zoom" title="Zoom" disabled><option value="fit">Fit</option><option value="0.25">25%</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option><option value="4">400%</option></select><button data-zoom-step="1" type="button" aria-label="Zoom in" title="Zoom in" disabled>${icon('plus')}</button></div>
      <button data-natural-size class="natural-size" type="button" aria-label="Restore natural size" title="Restore natural size" hidden disabled>${icon('maximize')}</button>
    </div>
    <button data-export class="done-button" type="button" aria-label="Done, export PNG" title="Export image as PNG" disabled>Done</button>
  </header>
  <nav class="tool-rail" aria-label="Editing tools">
    <button data-tool="crop" type="button" aria-pressed="true" aria-controls="crop-panel" disabled>${icon('crop')}<span>Crop</span></button>
    <button data-tool="finetune" type="button" aria-pressed="false" aria-controls="finetune-panel" disabled>${icon('adjustments-horizontal')}<span>Finetune</span></button>
    <button data-tool="filter" type="button" aria-pressed="false" aria-controls="filter-panel" disabled>${icon('filters')}<span>Filters</span></button>
    <button data-tool="annotate" type="button" aria-pressed="false" aria-controls="annotate-panel" disabled>${icon('pencil')}<span>Annotate</span></button>
    <button data-tool="resize" type="button" aria-pressed="false" aria-controls="resize-panel" disabled>${icon('aspect-ratio')}<span>Resize</span></button>
  </nav>
  <div data-stage class="stage">
    <canvas data-preview tabindex="0" role="img" aria-describedby="annotation-summary" aria-label="Image preview. Choose Rectangle or Line to draw. Drag annotations or handles to edit. Double-click text or press Enter with text selected to type on the image. Left and Right select objects. Delete or Backspace removes the selected object. Escape cancels a gesture."></canvas>
    <svg data-selection class="selection-overlay"></svg><svg data-crop-overlay class="crop-overlay" tabindex="-1" hidden></svg>
    <div data-inline-text-layer class="inline-text-layer" hidden><input data-inline-text class="inline-text" aria-label="Edit text on image" type="text" autocomplete="off" spellcheck="false" dir="ltr" /></div>
    <div data-crop-bar class="crop-bar" role="toolbar" aria-label="Crop actions" hidden><button data-orientation="left" type="button" aria-label="Rotate left" title="Rotate left 90°" disabled>${icon('rotate-2')}</button><button data-orientation="right" type="button" aria-label="Rotate right" title="Rotate right 90°" disabled>${icon('rotate-clockwise-2')}</button><span class="crop-bar-divider" aria-hidden="true"></span><button data-orientation="horizontal" type="button" aria-label="Flip horizontal" title="Flip horizontal" disabled>${icon('flip-vertical')}</button><button data-orientation="vertical" type="button" aria-label="Flip vertical" title="Flip vertical" disabled>${icon('flip-horizontal')}</button></div>
    <button data-crop-center class="crop-center" type="button" aria-label="Center crop" title="Center crop (Enter)" hidden>${icon('focus-centered')}</button>
    <button data-delete class="selection-delete" type="button" aria-label="Remove selected" title="Remove (Delete or Backspace)" hidden disabled>${icon('trash')}</button>
    <span data-compare-badge class="compare-badge" aria-hidden="true" hidden>Original</span>
    <span data-resize-badge class="resize-badge" aria-hidden="true" hidden></span>
    <div data-drop-overlay class="drop-overlay" aria-hidden="true" hidden><span>Drop image to open</span></div>
    <p id="annotation-summary" class="sr-only" role="status"><span data-count>0</span> objects. <span data-selected-description>No object selected.</span></p>
    <div data-empty class="empty-preview">${icon('photo')}<strong>A space for your next image</strong><span>Open, drop, or paste an image to start editing.</span></div>
  </div>
  <div class="tool-dock">
    <section data-panel="finetune" id="finetune-panel" class="finetune-panel" aria-label="Finetune controls" hidden>
      <div class="tune-controls">${adjustment('brightness', 'Brightness')}${adjustment('contrast', 'Contrast')}${adjustment('saturation', 'Saturation')}${adjustment('exposure', 'Exposure')}</div>
      <div class="tune-tabs" role="group" aria-label="Image adjustments"><button data-brightness type="button" aria-pressed="true" aria-controls="brightness-controls" disabled>Brightness</button><button data-contrast type="button" aria-pressed="false" aria-controls="contrast-controls" disabled>Contrast</button><button data-saturation type="button" aria-pressed="false" aria-controls="saturation-controls" disabled>Saturation</button><button data-exposure type="button" aria-pressed="false" aria-controls="exposure-controls" disabled>Exposure</button></div>
    </section>
    <section data-panel="filter" id="filter-panel" class="filter-panel" aria-label="Filters" hidden>
      <div data-strength-area class="strength-area">
        <div data-strength-controls id="filter-strength" class="strength-card" role="group" aria-label="Filter strength">
          <div class="adjustment-slider">
            <div class="adjustment-heading"><label class="adjustment-label" for="filter-strength-slider">Strength</label><div class="adjustment-readout"><span data-strength-value class="adjustment-value">—</span></div></div>
            <input data-strength-slider id="filter-strength-slider" aria-label="Filter strength" type="range" min="0" max="100" step="1" value="0" disabled />
          </div>
        </div>
      </div>
      <div class="filter-looks" role="group" aria-label="Filter looks">${looks.map(lookItem).join('')}</div>
    </section>
    <section data-panel="crop" id="crop-panel" class="crop-panel" aria-label="Crop and orientation">
      <div class="geometry-tools" role="group" aria-label="Image orientation"><button data-orientation="left" type="button" aria-label="Rotate left" title="Rotate left 90°" disabled>${icon('rotate-2')}</button><button data-orientation="right" type="button" aria-label="Rotate right" title="Rotate right 90°" disabled>${icon('rotate-clockwise-2')}</button><span class="divider"></span><button data-orientation="horizontal" type="button" aria-label="Flip horizontal" title="Flip horizontal" disabled>${icon('flip-vertical')}</button><button data-orientation="vertical" type="button" aria-label="Flip vertical" title="Flip vertical" disabled>${icon('flip-horizontal')}</button></div>
      <div data-crop-controls id="crop-controls" class="crop-controls" role="group" aria-label="Crop area" hidden>
        <div class="crop-ratios" role="group" aria-label="Crop aspect ratio"><button data-crop-ratio="free" type="button" aria-pressed="true">Free</button><button data-crop-ratio="original" type="button" aria-pressed="false">Original</button><button data-crop-ratio="1:1" type="button" aria-pressed="false">1:1</button><button data-crop-ratio="4:3" type="button" aria-pressed="false">4:3</button><button data-crop-ratio="16:9" type="button" aria-pressed="false">16:9</button></div>
        <div class="crop-fields" id="crop-fields"><label>X <input data-crop-field="x" aria-label="Crop X" type="number" min="0" step="1" /></label><label>Y <input data-crop-field="y" aria-label="Crop Y" type="number" min="0" step="1" /></label><label>Width <input data-crop-field="width" aria-label="Crop width" type="number" min="1" step="1" /></label><label>Height <input data-crop-field="height" aria-label="Crop height" type="number" min="1" step="1" /></label></div>
      </div>
    </section>
    <aside data-panel="annotate" id="annotate-panel" class="annotation-panel" aria-label="Annotation tools" hidden>
      <div class="add-tools">
        <button data-sharpie class="pill-button" type="button" aria-pressed="false" disabled>${icon('highlight')} Sharpie</button>
        <button data-rectangle class="pill-button" type="button" aria-pressed="false" disabled>${icon('rectangle')} Rectangle</button>
        <button data-line class="pill-button" type="button" aria-pressed="false" disabled>${icon('line')} Line</button>
        <button data-text class="pill-button" type="button" disabled>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 6V4h14v2M12 4v16M8 20h8" />
          </svg>
          Text
        </button>
      </div>
      <div data-style-controls class="style-controls">
        <div class="style-card" id="annotation-style">
          <fieldset data-text-controls class="annotation-controls text-controls" hidden disabled>
            <legend class="sr-only">Selected text</legend>
            <label class="text-content">Text
              <input data-text-content aria-label="Annotation text" type="text" autocomplete="off" />
            </label>
            <label>Size
              <input data-text-size aria-label="Text size" type="number" min="1" step="any" required />
            </label>
            ${colorPicker('text', 'Text color', '#ffffff')}
          </fieldset>
          <fieldset data-shape-controls class="annotation-controls shape-controls" hidden disabled>
            <legend class="sr-only">Shape style</legend>
            ${colorPicker('stroke', 'Line color', '#9378ff')}
            <label class="width-control"><span class="control-label">Line width</span>
              <span class="select-pill">
                <span data-stroke-preset-label class="select-pill-label">Medium large</span>
                <svg class="select-pill-chevron" aria-hidden="true" focusable="false" width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M1.25 1.25L5 5l3.75-3.75" /></svg>
                <select data-stroke-preset aria-label="Line width">
                  <option value="1">Extra small</option><option value="2">Small</option><option value="4">Medium small</option><option value="8">Medium</option><option value="12">Medium large</option><option value="16">Large</option><option value="24">Extra large</option><option value="custom">Custom</option>
                </select>
              </span>
            </label>
            <label data-custom-width class="custom-width" hidden>Width in pixels
              <input data-stroke-width aria-label="Stroke width" type="number" min="0" step="any" required />
            </label>
            <div data-rectangle-fill-controls class="fill-controls">
              ${colorPicker('fill', 'Fill color', '#1de0bc')}
              <label class="fill-toggle"><input data-no-fill aria-label="No fill" type="checkbox" /> No fill</label>
            </div>
          </fieldset>
        </div>
      </div>
      <p data-scene-empty class="tool-hint">Drag on the image to draw, or choose a shape or text.</p>
      <p data-annotation-hint class="annotation-hint">Drag to move. Drag corners or line endpoints to reshape.</p>
    </aside>
    <section data-panel="resize" id="resize-panel" class="resize-panel" aria-label="Resize controls" hidden>
      <form data-output-size class="output-size" aria-label="Output size"><fieldset data-size-controls disabled><legend class="sr-only">Output size in pixels</legend>
        <div data-size-area class="size-area">
          <div class="size-fields" id="size-fields">
            <label class="size-field"><input data-output-width aria-label="Output width" type="number" min="1" step="1" required /><span class="size-unit" aria-hidden="true">W</span></label>
            <label class="aspect-lock" title="Lock aspect ratio"><input data-aspect-lock type="checkbox" checked /><span class="sr-only">Lock aspect ratio</span><span class="lock-closed" aria-hidden="true">${icon('lock')}</span><span class="lock-open" aria-hidden="true">${icon('lock-open')}</span></label>
            <label class="size-field"><input data-output-height aria-label="Output height" type="number" min="1" step="1" required /><span class="size-unit" aria-hidden="true">H</span></label>
          </div>
        </div>
      </fieldset></form>
    </section>
  </div>
  <div class="status-bar"><p data-message role="status" aria-live="polite">Open an image to start editing.</p><span class="keyboard-hint">Esc to cancel</span></div>
  <canvas data-overflow-preview class="overflow-preview" aria-hidden="true" hidden></canvas>
</section>`;
