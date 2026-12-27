import { icon } from './icons.js';
import { colorPicker } from './color-picker.js';
import { escapeHtml, format } from './labels.js';
import type { ImageEditorLabels } from './labels.js';
import { imageBackgroundNames, imageFilterNames } from '@onwrite/quadro-core';
import type { ImageBackgroundName, ImageFilterName } from '@onwrite/quadro-core';

type Look = 'original' | ImageFilterName;

// Typed by look, so a filter added to the core without a label fails the typecheck.
export const lookLabels: Record<Look, keyof ImageEditorLabels> = {
  original: 'lookOriginal', vivid: 'lookVivid', warm: 'lookWarm', cool: 'lookCool', fade: 'lookFade', film: 'lookFilm',
  mono: 'lookMono', noir: 'lookNoir', dramatic: 'lookDramatic',
};

const looks: readonly Look[] = ['original', ...imageFilterNames];

type Backdrop = 'none' | ImageBackgroundName;

export const backgroundLabels: Record<Backdrop, keyof ImageEditorLabels> = {
  none: 'backgroundNone', cobalt: 'backgroundCobalt', aurora: 'backgroundAurora', violet: 'backgroundViolet',
  sunset: 'backgroundSunset', peach: 'backgroundPeach', mint: 'backgroundMint', graphite: 'backgroundGraphite', paper: 'backgroundPaper',
};

const backgrounds: readonly Backdrop[] = ['none', ...imageBackgroundNames];

type Adjustment = 'brightness' | 'contrast' | 'saturation' | 'exposure';
const resetLabels = { brightness: 'resetBrightness', contrast: 'resetContrast', saturation: 'resetSaturation', exposure: 'resetExposure' } as const;

/** One crop preset chip: its label and the ratio it holds the frame to. */
export interface CropPresetView { readonly label: string }

/** The editor's markup. Every label is host text, so each is escaped here. */
export function view(t: ImageEditorLabels, presets: readonly CropPresetView[]): string {
  const l = Object.fromEntries(Object.entries(t).map(([key, value]) => [key, escapeHtml(value)])) as unknown as ImageEditorLabels;
  // Thumbnails are drawn at twice their 64 × 44 CSS size for sharp high-density screens.
  const lookItem = (look: Look): string => `<button data-look="${look}" class="look-item" type="button" aria-pressed="${look === 'original'}" disabled><canvas data-look-thumb class="look-thumb" width="128" height="88" aria-hidden="true"></canvas><span>${l[lookLabels[look]]}</span></button>`;
  const backgroundItem = (name: Backdrop): string => `<button data-background="${name}" class="look-item" type="button" aria-pressed="${name === 'none'}" disabled>${name === 'none' ? '<span class="look-thumb no-background" aria-hidden="true"></span>' : '<canvas class="look-thumb" width="128" height="88" aria-hidden="true"></canvas>'}<span>${l[backgroundLabels[name]]}</span></button>`;
  const backgroundSlider = (key: 'padding' | 'corners' | 'shadow', max: number, step: number): string => `<div class="adjustment-slider">
          <div class="adjustment-heading"><label class="adjustment-label" for="background-${key}-slider">${l[key]}</label><div class="adjustment-readout"><span data-background-${key}-value class="adjustment-value">—</span></div></div>
          <input data-background-${key}-slider id="background-${key}-slider" type="range" min="0" max="${max}" step="${step}" value="0" disabled />
        </div>`;
  const adjustment = (key: Adjustment): string => `<div data-${key}-controls id="${key}-controls" class="adjustment-controls" data-selected="false" role="group" aria-label="${escapeHtml(format(t.adjustmentGroup, { name: t[key] }))}">
    <div class="adjustment-slider">
      <div class="adjustment-heading"><label class="adjustment-label" for="${key}-slider">${l[key]}</label><div class="adjustment-readout"><span data-${key}-value class="adjustment-value">0</span><button data-reset-${key} class="adjustment-reset" type="button" aria-label="${l[resetLabels[key]]}" title="${l[resetLabels[key]]}" disabled>${icon('rotate-2')}</button></div></div>
      <input data-${key}-slider id="${key}-slider" aria-label="${l[key]}" type="range" min="${key === 'exposure' ? '-200' : '0'}" max="200" step="1" value="${key === 'exposure' ? '0' : '100'}" />
    </div>
  </div>`;
  // The count sits in its own element so it can change without rewriting the sentence.
  const [countBefore, countAfter] = l.objectCount.includes('{count}') ? l.objectCount.split(/\{count\}(.*)/s) : ['', l.objectCount];
  const count = `${countBefore}<span data-count${l.objectCount.includes('{count}') ? '' : ' hidden'}>0</span>${countAfter ?? ''}`;
  const orientation = `<button data-orientation="left" type="button" aria-label="${l.rotateLeft}" title="${l.rotateLeftTitle}" disabled>${icon('rotate-2')}</button><button data-orientation="right" type="button" aria-label="${l.rotateRight}" title="${l.rotateRightTitle}" disabled>${icon('rotate-clockwise-2')}</button>`;
  const flips = `<button data-orientation="horizontal" type="button" aria-label="${l.flipHorizontal}" title="${l.flipHorizontal}" disabled>${icon('flip-vertical')}</button><button data-orientation="vertical" type="button" aria-label="${l.flipVertical}" title="${l.flipVertical}" disabled>${icon('flip-horizontal')}</button>`;
  return `<section class="workbench" aria-label="${l.editor}">
  <header class="toolbar">
    <div class="file-tools">
      <button data-close class="close-button" type="button" aria-label="${l.close}" title="${l.close}" hidden>${icon('x')}</button>
      <label class="open-button" title="${l.openImage}">${icon('folder-open')}<span class="sr-only">${l.openImage}</span><input data-file aria-label="${l.openImage}" type="file" accept="image/*" /></label>
      <button data-revert class="revert-button" type="button" aria-label="${l.revert}" title="${l.revertTitle}" disabled>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7M12 7v5l3 2" />
        </svg>
      </button>
      <button data-compare class="compare-button" type="button" aria-label="${l.compare}" title="${l.compareTitle}" disabled>${icon('eye')}</button>
      <span data-image-info class="image-info"><span data-image-name class="image-name">${l.noImage}</span><span data-image-dims class="image-dims"></span></span>
    </div>
    <div class="view-tools">
      <div class="segmented history-tools" role="group" aria-label="${l.history}"><button data-undo type="button" aria-label="${l.undo}" title="${l.undo}" disabled>${icon('arrow-back-up')}</button><button data-redo type="button" aria-label="${l.redo}" title="${l.redo}" disabled>${icon('arrow-forward-up')}</button></div>
      <div class="segmented zoom-tools" role="group" aria-label="${l.zoomGroup}"><button data-zoom-step="-1" type="button" aria-label="${l.zoomOut}" title="${l.zoomOut}" disabled>${icon('minus')}</button><select data-zoom aria-label="${l.zoom}" title="${l.zoom}" disabled><option value="fit">${l.zoomFit}</option><option value="0.25">25%</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option><option value="4">400%</option></select><button data-zoom-step="1" type="button" aria-label="${l.zoomIn}" title="${l.zoomIn}" disabled>${icon('plus')}</button></div>
      <button data-natural-size class="natural-size" type="button" aria-label="${l.naturalSize}" title="${l.naturalSize}" hidden disabled>${icon('maximize')}</button>
    </div>
    <button data-export class="done-button" type="button" aria-label="${l.doneLabel}" title="${l.doneTitle}" disabled>${l.done}</button>
  </header>
  <nav class="tool-rail" aria-label="${l.tools}">
    <button data-tool="crop" type="button" aria-pressed="true" aria-controls="crop-panel" disabled>${icon('crop')}<span>${l.crop}</span></button>
    <button data-tool="finetune" type="button" aria-pressed="false" aria-controls="finetune-panel" disabled>${icon('adjustments-horizontal')}<span>${l.finetune}</span></button>
    <button data-tool="filter" type="button" aria-pressed="false" aria-controls="filter-panel" disabled>${icon('filters')}<span>${l.filters}</span></button>
    <button data-tool="background" type="button" aria-pressed="false" aria-controls="background-panel" disabled>${icon('background')}<span>${l.background}</span></button>
    <button data-tool="annotate" type="button" aria-pressed="false" aria-controls="annotate-panel" disabled>${icon('pencil')}<span>${l.annotate}</span></button>
    <button data-tool="resize" type="button" aria-pressed="false" aria-controls="resize-panel" disabled>${icon('aspect-ratio')}<span>${l.resize}</span></button>
  </nav>
  <div data-stage class="stage">
    <canvas data-preview tabindex="0" role="img" aria-describedby="annotation-summary" aria-label="${l.preview}"></canvas>
    <svg data-selection class="selection-overlay"></svg><svg data-crop-overlay class="crop-overlay" tabindex="0" role="application" aria-label="${l.cropFrame}" hidden></svg>
    <div data-inline-text-layer class="inline-text-layer" hidden><input data-inline-text class="inline-text" aria-label="${l.editText}" type="text" autocomplete="off" spellcheck="false" dir="ltr" /></div>
    <button data-crop-center class="crop-center" type="button" aria-label="${l.centerCrop}" title="${l.centerCropTitle}" hidden>${icon('focus-centered')}</button>
    <button data-delete class="selection-delete" type="button" aria-label="${l.removeSelected}" title="${l.removeSelectedTitle}" hidden disabled>${icon('trash')}</button>
    <span data-compare-badge class="compare-badge" aria-hidden="true" hidden>${l.compareBadge}</span>
    <span data-resize-badge class="resize-badge" aria-hidden="true" hidden></span>
    <div data-drop-overlay class="drop-overlay" aria-hidden="true" hidden><span>${l.dropImage}</span></div>
    <p id="annotation-summary" class="sr-only" role="status">${count} <span data-selected-description>${l.noObjectSelected}</span></p>
    <div data-empty class="empty-preview">${icon('photo')}<strong>${l.emptyTitle}</strong><span>${l.emptyHint}</span></div>
  </div>
  <div class="tool-dock">
    <section data-panel="finetune" id="finetune-panel" class="finetune-panel" aria-label="${l.finetunePanel}" hidden>
      <div class="tune-controls">${adjustment('brightness')}${adjustment('contrast')}${adjustment('saturation')}${adjustment('exposure')}</div>
      <div class="tune-tabs" role="group" aria-label="${l.adjustments}"><button data-brightness type="button" aria-pressed="true" aria-controls="brightness-controls" disabled>${l.brightness}</button><button data-contrast type="button" aria-pressed="false" aria-controls="contrast-controls" disabled>${l.contrast}</button><button data-saturation type="button" aria-pressed="false" aria-controls="saturation-controls" disabled>${l.saturation}</button><button data-exposure type="button" aria-pressed="false" aria-controls="exposure-controls" disabled>${l.exposure}</button></div>
    </section>
    <section data-panel="filter" id="filter-panel" class="filter-panel" aria-label="${l.filters}" hidden>
      <div data-strength-area class="strength-area">
        <div data-strength-controls id="filter-strength" class="strength-card" role="group" aria-label="${l.filterStrengthGroup}">
          <div class="adjustment-slider">
            <div class="adjustment-heading"><label class="adjustment-label" for="filter-strength-slider">${l.strength}</label><div class="adjustment-readout"><span data-strength-value class="adjustment-value">—</span></div></div>
            <input data-strength-slider id="filter-strength-slider" aria-label="${l.filterStrength}" type="range" min="0" max="100" step="1" value="0" disabled />
          </div>
        </div>
      </div>
      <div class="look-strip" role="group" aria-label="${l.filterLooks}">${looks.map(lookItem).join('')}</div>
    </section>
    <section data-panel="background" id="background-panel" class="background-panel" aria-label="${l.background}" hidden>
      <div class="background-settings" role="group" aria-label="${l.backgroundSettings}">
        ${backgroundSlider('padding', 50, 1)}
        ${backgroundSlider('corners', 50, 0.5)}
        ${backgroundSlider('shadow', 100, 1)}
      </div>
      <div class="look-strip" role="group" aria-label="${l.backgrounds}">${backgrounds.map(backgroundItem).join('')}</div>
    </section>
    <section data-panel="crop" id="crop-panel" class="crop-panel" aria-label="${l.cropPanel}">
      <div class="geometry-tools" role="group" aria-label="${l.orientation}">${orientation}<span class="divider"></span>${flips}</div>
      <div data-crop-controls id="crop-controls" class="crop-controls" role="group" aria-label="${l.cropArea}" hidden>
        <div class="crop-ratios" role="group" aria-label="${l.cropRatios}">${presets.map((preset, index) => `<button data-crop-preset="${index}" type="button" aria-pressed="${index === 0}">${escapeHtml(preset.label)}</button>`).join('')}</div>
        <div class="crop-fields" id="crop-fields"><label>${l.cropX} <input data-crop-field="x" aria-label="${l.cropXLabel}" type="number" min="0" step="1" /></label><label>${l.cropY} <input data-crop-field="y" aria-label="${l.cropYLabel}" type="number" min="0" step="1" /></label><label>${l.cropWidth} <input data-crop-field="width" aria-label="${l.cropWidthLabel}" type="number" min="1" step="1" /></label><label>${l.cropHeight} <input data-crop-field="height" aria-label="${l.cropHeightLabel}" type="number" min="1" step="1" /></label></div>
      </div>
    </section>
    <aside data-panel="annotate" id="annotate-panel" class="annotation-panel" aria-label="${l.annotationPanel}" hidden>
      <div class="add-tools">
        <button data-marker class="pill-button" type="button" aria-pressed="false" disabled>${icon('highlight')} ${l.marker}</button>
        <button data-rectangle class="pill-button" type="button" aria-pressed="false" disabled>${icon('rectangle')} ${l.rectangle}</button>
        <button data-line class="pill-button" type="button" aria-pressed="false" disabled>${icon('line')} ${l.line}</button>
        <button data-text class="pill-button" type="button" disabled>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 6V4h14v2M12 4v16M8 20h8" />
          </svg>
          ${l.text}
        </button>
      </div>
      <div data-style-controls class="style-controls">
        <div class="style-card" id="annotation-style">
          <fieldset data-text-controls class="annotation-controls text-controls" hidden disabled>
            <legend class="sr-only">${l.selectedText}</legend>
            <label class="text-content">${l.text}
              <input data-text-content aria-label="${l.textContent}" type="text" autocomplete="off" />
            </label>
            <label>${l.textSize}
              <input data-text-size aria-label="${l.textSizeLabel}" type="number" min="1" step="any" required />
            </label>
            ${colorPicker('text', t.textColor, '#ffffff', t)}
          </fieldset>
          <fieldset data-shape-controls class="annotation-controls shape-controls" hidden disabled>
            <legend class="sr-only">${l.shapeStyle}</legend>
            ${colorPicker('stroke', t.lineColor, '#9378ff', t)}
            <label class="width-control"><span class="control-label">${l.lineWidth}</span>
              <span class="select-pill">
                <span data-stroke-preset-label class="select-pill-label">${l.widthMediumLarge}</span>
                <svg class="select-pill-chevron" aria-hidden="true" focusable="false" width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M1.25 1.25L5 5l3.75-3.75" /></svg>
                <select data-stroke-preset aria-label="${l.lineWidth}">
                  <option value="1">${l.widthExtraSmall}</option><option value="2">${l.widthSmall}</option><option value="4">${l.widthMediumSmall}</option><option value="8">${l.widthMedium}</option><option value="12">${l.widthMediumLarge}</option><option value="16">${l.widthLarge}</option><option value="24">${l.widthExtraLarge}</option><option value="custom">${l.widthCustom}</option>
                </select>
              </span>
            </label>
            <label data-custom-width class="custom-width" hidden>${l.widthPixels}
              <input data-stroke-width aria-label="${l.strokeWidth}" type="number" min="0" step="any" required />
            </label>
            <div data-rectangle-fill-controls class="fill-controls">
              ${colorPicker('fill', t.fillColor, '#1de0bc', t)}
              <label class="fill-toggle"><input data-no-fill aria-label="${l.noFill}" type="checkbox" /> ${l.noFill}</label>
            </div>
          </fieldset>
        </div>
      </div>
      <p data-scene-empty class="tool-hint">${l.annotateEmptyHint}</p>
      <p data-annotation-hint class="annotation-hint">${l.annotateHint}</p>
    </aside>
    <section data-panel="resize" id="resize-panel" class="resize-panel" aria-label="${l.resizePanel}" hidden>
      <form data-output-size class="output-size" aria-label="${l.outputSize}"><fieldset data-size-controls disabled><legend class="sr-only">${l.outputSizePixels}</legend>
        <div data-size-area class="size-area">
          <div class="size-fields" id="size-fields">
            <label class="size-field"><input data-output-width aria-label="${l.outputWidth}" type="number" min="1" step="1" required /><span class="size-unit" aria-hidden="true">${l.widthUnit}</span></label>
            <label class="aspect-lock" title="${l.aspectLock}"><input data-aspect-lock type="checkbox" checked /><span class="sr-only">${l.aspectLock}</span><span class="lock-closed" aria-hidden="true">${icon('lock')}</span><span class="lock-open" aria-hidden="true">${icon('lock-open')}</span></label>
            <label class="size-field"><input data-output-height aria-label="${l.outputHeight}" type="number" min="1" step="1" required /><span class="size-unit" aria-hidden="true">${l.heightUnit}</span></label>
          </div>
        </div>
      </fieldset></form>
    </section>
  </div>
  <div class="status-bar"><p data-message role="status" aria-live="polite">${l.startHint}</p><span class="keyboard-hint">${l.escToCancel}</span></div>
  <canvas data-overflow-preview class="overflow-preview" aria-hidden="true" hidden></canvas>
</section>`;
}
