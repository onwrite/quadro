export const view = `<section class="workbench" aria-label="Image editor">
  <div class="toolbar">
    <div class="toolbar-group">
      <label class="button open-button">Open image<input data-file type="file" accept="image/*" /></label>
    </div>
    <div class="toolbar-group">
      <button data-undo class="icon-button" type="button" aria-label="Undo" disabled><span aria-hidden="true">↶</span> <span>Undo</span></button>
      <button data-redo class="icon-button" type="button" aria-label="Redo" disabled><span aria-hidden="true">↷</span> <span>Redo</span></button>
      <span class="toolbar-divider" aria-hidden="true"></span>
      <button data-export class="button export-button" type="button" disabled>Export PNG <span aria-hidden="true">↗</span></button>
    </div>
  </div>
  <div class="workspace">
    <div class="preview-column">
      <div class="image-tools" role="group" aria-label="Image tools">
        <button data-orientation="left" type="button" title="Rotate left 90°" disabled><span aria-hidden="true">↶</span> Rotate left</button>
        <button data-orientation="right" type="button" title="Rotate right 90°" disabled><span aria-hidden="true">↷</span> Rotate right</button>
        <button data-orientation="horizontal" type="button" disabled><span aria-hidden="true">↔</span> Flip horizontal</button>
        <button data-orientation="vertical" type="button" disabled><span aria-hidden="true">↕</span> Flip vertical</button>
        <button data-crop type="button" aria-expanded="false" aria-controls="crop-controls" disabled><span aria-hidden="true">⌗</span> Crop</button>
        <button data-brightness type="button" aria-expanded="false" aria-controls="brightness-controls" disabled><span aria-hidden="true">☀</span> Brightness</button>
        <button data-contrast type="button" aria-expanded="false" aria-controls="contrast-controls" disabled><span aria-hidden="true">◐</span> Contrast</button>
        <button data-saturation type="button" aria-expanded="false" aria-controls="saturation-controls" disabled><span aria-hidden="true">◉</span> Saturation</button>
      </div>
      <div data-brightness-controls id="brightness-controls" class="adjustment-controls" role="group" aria-label="Brightness adjustment" hidden>
        <label class="adjustment-slider">Brightness <input data-brightness-slider aria-label="Brightness" type="range" min="0" max="200" step="1" value="100" /><span data-brightness-value>100%</span></label>
        <div class="adjustment-actions"><button data-brightness-apply class="button export-button" type="button" aria-label="Apply brightness">Apply</button><button data-brightness-cancel class="button" type="button" aria-label="Cancel brightness">Cancel</button><button data-brightness-reset class="quiet-button" type="button" aria-label="Reset brightness">Reset</button></div>
      </div>
      <div data-contrast-controls id="contrast-controls" class="adjustment-controls" role="group" aria-label="Contrast adjustment" hidden>
        <label class="adjustment-slider">Contrast <input data-contrast-slider aria-label="Contrast" type="range" min="0" max="200" step="1" value="100" /><span data-contrast-value>100%</span></label>
        <div class="adjustment-actions"><button data-contrast-apply class="button export-button" type="button" aria-label="Apply contrast">Apply</button><button data-contrast-cancel class="button" type="button" aria-label="Cancel contrast">Cancel</button><button data-contrast-reset class="quiet-button" type="button" aria-label="Reset contrast">Reset</button></div>
      </div>
      <div data-saturation-controls id="saturation-controls" class="adjustment-controls" role="group" aria-label="Saturation adjustment" hidden>
        <label class="adjustment-slider">Saturation <input data-saturation-slider aria-label="Saturation" type="range" min="0" max="200" step="1" value="100" /><span data-saturation-value>100%</span></label>
        <div class="adjustment-actions"><button data-saturation-apply class="button export-button" type="button" aria-label="Apply saturation">Apply</button><button data-saturation-cancel class="button" type="button" aria-label="Cancel saturation">Cancel</button><button data-saturation-reset class="quiet-button" type="button" aria-label="Reset saturation">Reset</button></div>
      </div>
      <div data-crop-controls id="crop-controls" class="crop-controls" role="group" aria-label="Crop area" hidden>
        <div class="crop-fields">
          <label>X <input data-crop-field="x" aria-label="Crop X" type="number" min="0" step="1" /></label>
          <label>Y <input data-crop-field="y" aria-label="Crop Y" type="number" min="0" step="1" /></label>
          <label>Width <input data-crop-field="width" aria-label="Crop width" type="number" min="1" step="1" /></label>
          <label>Height <input data-crop-field="height" aria-label="Crop height" type="number" min="1" step="1" /></label>
        </div>
        <div class="crop-actions"><button data-crop-apply class="button export-button" type="button">Apply crop</button><button data-crop-cancel class="button" type="button">Cancel crop</button></div>
      </div>
      <div data-stage class="stage">
        <canvas data-preview tabindex="0" role="img" aria-label="Image preview. Drag annotations to move them and rectangle corners to resize. Escape cancels a gesture."></canvas>
        <svg data-selection class="selection-overlay"></svg>
        <svg data-crop-overlay class="crop-overlay" hidden></svg>
        <span data-empty class="empty-preview">Open an image to get started.</span>
      </div>
      <div class="preview-footer"><span data-image-info>No image loaded</span><label class="zoom-label">Zoom <select data-zoom aria-label="Zoom" disabled><option value="fit">Fit</option><option value="0.5">50%</option><option value="1">100%</option><option value="2">200%</option></select></label></div>
      <form data-output-size class="output-size" aria-label="Output size">
        <fieldset data-size-controls disabled>
          <legend>Output size <span>pixels</span></legend>
          <div class="size-fields">
            <label>Width <input data-output-width aria-label="Output width" type="number" min="1" step="1" required /></label>
            <label>Height <input data-output-height aria-label="Output height" type="number" min="1" step="1" required /></label>
            <label class="aspect-lock"><input data-aspect-lock type="checkbox" checked /> Lock aspect ratio</label>
          </div>
          <div class="size-actions"><button class="button" type="submit">Apply size</button><button data-output-reset class="quiet-button" type="button">Reset size</button></div>
        </fieldset>
      </form>
    </div>
    <aside class="sidebar" aria-label="Annotation tools">
      <p class="eyebrow">MAKE YOUR MARK</p><h2>Annotations</h2><p class="tool-hint">Drag shapes to move. Drag rectangle corners to resize.</p>
      <div class="add-tools"><button data-rectangle type="button" disabled><span aria-hidden="true">▭</span> Rectangle</button><button data-line type="button" disabled><span aria-hidden="true">╱</span> Line</button></div>
      <div class="scene-heading"><label for="annotation-list">On this image</label><span data-count>0</span></div>
      <select data-annotations id="annotation-list" size="6" aria-label="Annotations" disabled></select>
      <p data-scene-empty class="scene-empty">A fresh start.<br />Your annotations will appear here.</p>
      <button data-delete class="delete-button" type="button" disabled>Remove selected</button>
      <div class="tip"><span aria-hidden="true">↗</span><p>Your original stays untouched.<br />Export saves a new PNG.</p></div>
    </aside>
  </div>
  <div class="status-bar"><p data-message role="status" aria-live="polite">Open an image to start editing.</p><span>Drag to move · Esc to cancel</span></div>
</section>`;
