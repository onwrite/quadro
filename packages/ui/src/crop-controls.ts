import { updateImageGeometry } from '@onwrite/quadro-core';
import type { Rect, Size } from '@onwrite/quadro-core';
import type { EditorContext } from './context.js';
import { fitAspect } from './crop.js';
import type { createCropOverlay } from './crop.js';
import { findElement } from './elements.js';
import { format } from './labels.js';
import type { ImageEditorCropPreset } from './options.js';
import { naturalOutputSize } from './output-size.js';
import type { Viewport } from './viewport.js';

/** The Crop panel: ratio presets, frame fields, and rotate and flip. The frame itself is in `crop.ts`. */
export function bindCropControls(context: EditorContext, crop: ReturnType<typeof createCropOverlay>, viewport: Viewport,
  presets: readonly ImageEditorCropPreset[], showOutputSize: () => Size) {
  const { root, t, listen, status, report, command, sync } = context;
  const controls = findElement(root, '[data-crop-controls]');
  const orientationButtons = root.querySelectorAll<HTMLButtonElement>('[data-orientation]');
  const presetButtons = root.querySelectorAll<HTMLButtonElement>('[data-crop-preset]');
  const fields = root.querySelectorAll<HTMLInputElement>('[data-crop-field]');
  // The selected crop preset; each image starts on the first.
  let selectedPreset = 0;

  function orient(action: string): void {
    command(({ editor }) => {
      const geometry = editor.state.document.geometry;
      const turns = Math.round(geometry.rotation / (Math.PI / 2));
      if (action === 'left' || action === 'right') {
        editor.updateGeometry({
          rotation: ((turns + (action === 'left' ? 3 : 1)) % 4) * Math.PI / 2,
          outputSize: geometry.outputSize ? { width: geometry.outputSize.height, height: geometry.outputSize.width } : null,
        });
        status(action === 'left' ? t.rotatedLeft : t.rotatedRight);
      } else if (action === 'horizontal' || action === 'vertical') {
        // Core flips precede rotation; the UI flips along the displayed axes.
        const axis = (action === 'horizontal') !== (turns % 2 !== 0) ? 'flipX' : 'flipY';
        editor.updateGeometry({ [axis]: !geometry[axis] });
        status(action === 'horizontal' ? t.flippedHorizontally : t.flippedVertically);
      }
      if (context.tool === 'crop') viewport.beginCrop(true);
      viewport.resetPan();
      viewport.refresh();
    });
  }

  for (const button of orientationButtons) button.addEventListener('click', () => orient(button.dataset.orientation!), listen);
  for (const button of presetButtons) button.addEventListener('click', () => command(() => {
    selectedPreset = Number(button.dataset.cropPreset);
    crop.setAspect(presets[selectedPreset]!.ratio);
    sync();
  }), listen);
  for (const field of fields) field.addEventListener('change', () => {
    const key = field.dataset.cropField as keyof Rect;
    const requested = field.valueAsNumber;
    try { crop.setRect({ [key]: requested }); }
    catch (error) { field.value = String(crop.rect?.[key] ?? ''); report(error); return; }
    // A value past the image's edge is limited to it; say so rather than silently changing the field.
    const applied = crop.rect?.[key];
    if (applied !== undefined && applied !== Math.round(requested)) {
      const limited = { x: t.cropXLimited, y: t.cropYLimited, width: t.cropWidthLimited, height: t.cropHeightLimited }[key];
      status(format(limited, { value: applied }));
    }
  }, listen);

  return {
    // A numeric first preset crops each image to its ratio as it opens; Revert returns there.
    startingCrop(source: Size): Rect {
      const ratio = presets[0]!.ratio;
      return typeof ratio === 'number' ? fitAspect(source, ratio) : { x: 0, y: 0, width: source.width, height: source.height };
    },
    /** Returns to the first preset, for a new or reverted image. */
    reset(): void {
      selectedPreset = 0;
      crop.setAspect(presets[0]!.ratio, false);
    },
    /** Shows the frame's position and size in the fields, or empties them without a frame. */
    showFrame(rect: Rect | null): void {
      const bounds = rect ? crop.bounds : null;
      for (const field of fields) {
        const key = field.dataset.cropField as keyof Rect;
        field.value = rect ? String(rect[key]) : '';
        if (rect && bounds) {
          field.max = String(key === 'x' ? bounds.width - rect.width : key === 'y' ? bounds.height - rect.height : key === 'width' ? bounds.width - rect.x : bounds.height - rect.y);
        }
      }
    },
    /** A released frame or an entered field applies the crop at once, as one undo step, then the
     * view centres on it with the rest of the image dimmed around it. */
    commit(sourceRect: Rect): void {
      if (!context.session || context.disposed) return;
      const { editor } = context.session;
      const document = editor.state.document;
      // An explicit output size keeps its scale relative to the natural size.
      const explicit = document.geometry.outputSize;
      try {
        let size: Size | null = null;
        if (explicit) {
          const before = naturalOutputSize(document);
          const after = naturalOutputSize(updateImageGeometry(document, { crop: sourceRect }));
          size = {
            width: Math.max(1, Math.round(after.width * explicit.width / before.width)),
            height: Math.max(1, Math.round(after.height * explicit.height / before.height)),
          };
        }
        editor.updateGeometry({ crop: sourceRect, outputSize: size });
      }
      catch (error) { report(error); crop.begin(editor.state.document); viewport.placeCropCenter(); return; }
      crop.begin(editor.state.document);
      viewport.placeCropCenter();
      status(format(t.cropApplied, showOutputSize()));
    },
    sync(busy: boolean): void {
      const disabled = context.session === null || busy;
      for (const button of orientationButtons) button.disabled = disabled;
      controls.hidden = crop.rect === null;
      for (const button of presetButtons) {
        button.disabled = disabled;
        button.setAttribute('aria-pressed', String(Number(button.dataset.cropPreset) === selectedPreset));
      }
    },
  };
}
