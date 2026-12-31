import type { ImageBackground, ImageDocument, ImageFilterName } from '@onwrite/quadro-core';
import { renderBackgroundThumbnail } from '@onwrite/quadro-browser';
import type { EditorController } from '@onwrite/quadro-browser';
import type { EditorContext } from './context.js';
import { findElement, setText } from './elements.js';
import { format } from './labels.js';
import { bindSliderGestures } from './slider-gestures.js';
import type { SliderGesture } from './slider-gestures.js';
import { backgroundLabels, lookLabels } from './view.js';
import type { Viewport } from './viewport.js';

const defaultBackground: Omit<ImageBackground, 'name'> = { padding: 0.1, cornerRadius: 0.02, shadow: 0.5 };

function thumbnailKey(document: ImageDocument): string {
  return JSON.stringify([document.source, document.geometry, document.adjustments]);
}

/** The Finetune, Filter, and Background panels: their sliders, choices, and thumbnails. */
export function bindImageControls(context: EditorContext, viewport: Viewport, isCropping: () => boolean) {
  const { root, t, listen, cropOnly, status, report, command, sync } = context;
  const lookStrips = root.querySelectorAll<HTMLElement>('.look-strip');
  const lookButtons = root.querySelectorAll<HTMLButtonElement>('[data-look]');
  const backgroundButtons = root.querySelectorAll<HTMLButtonElement>('[data-background]');
  const adjustmentControls = ([
    ['brightness', 'brightnessValue'], ['contrast', 'contrastValue'], ['saturation', 'saturationValue'],
    ['exposure', 'exposureValue'],
  ] as const).map(([key, valueText]) => ({
    key,
    label: t[key],
    valueText: t[valueText],
    tool: 'finetune',
    neutral: key === 'exposure' ? 0 : 1,
    button: findElement<HTMLButtonElement>(root, `[data-${key}]`),
    panel: findElement(root, `[data-${key}-controls]`),
    slider: findElement<HTMLInputElement>(root, `[data-${key}-slider]`),
    value: findElement(root, `[data-${key}-value]`),
    reset: findElement<HTMLButtonElement>(root, `[data-reset-${key}]`),
    read: (document: ImageDocument) => document.adjustments[key],
    write: (editor: EditorController, value: number) => { editor.updateAdjustments({ [key]: value }); },
  }));
  const strengthValue = findElement(root, '[data-strength-value]');
  const strength: SliderGesture = {
    label: t.filterStrength,
    tool: 'filter',
    slider: findElement<HTMLInputElement>(root, '[data-strength-slider]'),
    read: document => document.filter?.strength ?? 0,
    write: (editor, value) => {
      const filter = editor.state.document.filter;
      if (filter) editor.updateFilter({ name: filter.name, strength: value });
    },
  };
  const backgroundControls = ([
    ['padding', 'padding', 'paddingValue'], ['corners', 'cornerRadius', 'cornersValue'], ['shadow', 'shadow', 'shadowValue'],
  ] as const).map(([name, key, valueText]) => ({
    key,
    label: t[name],
    valueText: t[valueText],
    tool: 'background',
    slider: findElement<HTMLInputElement>(root, `[data-background-${name}-slider]`),
    value: findElement(root, `[data-background-${name}-value]`),
    read: (document: ImageDocument) => document.background?.[key] ?? 0,
    write: (editor: EditorController, value: number) => {
      const { background } = editor.state.document;
      if (!background) return;
      editor.updateBackground({ ...background, [key]: value });
      // Padding changes the output's size, so fit it again.
      if (key === 'padding') viewport.refresh();
    },
  }));
  let selectedAdjustment = adjustmentControls[0]!;
  // Filter thumbnails redraw only when what they show changes: the image, its geometry or adjustments.
  let thumbnailsKey = '';
  let thumbnailFrame: number | null = null;

  const sliders = bindSliderGestures(context, {
    isCropping,
    onStart: gesture => { selectedAdjustment = adjustmentControls.find(control => control === gesture) ?? selectedAdjustment; },
    // Canceling padding restores the output's size.
    onCancel: gesture => { if (gesture.tool === 'background') viewport.refresh(); },
  });

  function syncStripFades(): void {
    for (const strip of lookStrips) {
      const scrollable = strip.scrollWidth > strip.clientWidth + 1;
      strip.toggleAttribute('data-fade-left', scrollable && strip.scrollLeft > 2);
      strip.toggleAttribute('data-fade-right', scrollable && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2);
    }
  }

  // Thumbnails show each look at full strength on the image as it currently stands: same crop,
  // orientation and adjustments, without annotations.
  function scheduleThumbnails(): void {
    if (!context.session || context.disposed || context.tool !== 'filter' || thumbnailFrame !== null) return;
    if (thumbnailKey(context.session.editor.state.document) === thumbnailsKey) return;
    thumbnailFrame = requestAnimationFrame(() => {
      thumbnailFrame = null;
      if (!context.session || context.disposed || context.tool !== 'filter') return;
      const { editor } = context.session;
      const key = thumbnailKey(editor.state.document);
      try {
        for (const button of lookButtons) {
          const look = button.dataset.look!;
          editor.renderFilterThumbnail(button.querySelector('canvas')!,
            look === 'original' ? null : { name: look as ImageFilterName, strength: 1 });
        }
        // Only a complete pass counts as drawn, so a failed one is tried again on the next change.
        thumbnailsKey = key;
      } catch (error) { report(error); }
    });
  }

  for (const control of adjustmentControls) {
    control.reset.addEventListener('click', () => {
      command(({ editor }) => editor.updateAdjustments({ [control.key]: control.neutral }));
      control.slider.focus({ preventScroll: true });
    }, listen);
    control.slider.addEventListener('dblclick', () => {
      if (!context.session || context.session.editor.state.document.adjustments[control.key] === control.neutral) return;
      command(({ editor }) => editor.updateAdjustments({ [control.key]: control.neutral }));
    }, listen);
    control.slider.addEventListener('focus', () => {
      selectedAdjustment = control;
      sync();
    }, listen);
    control.button.addEventListener('click', () => command(() => {
      context.tool = 'finetune';
      selectedAdjustment = control;
      sync();
      control.slider.focus({ preventScroll: true });
    }), listen);
    sliders.bind(control);
  }
  sliders.bind(strength);
  for (const control of backgroundControls) sliders.bind(control);
  for (const button of lookButtons) button.addEventListener('click', () => command(({ editor }) => {
    context.tool = 'filter';
    const look = button.dataset.look!;
    const label = t[lookLabels[look as keyof typeof lookLabels]];
    // A new look keeps the current strength, so trying looks compares like with like. A look at
    // 0% shows nothing, so the next one starts at full strength instead. As a one-step transaction it
    // previews at display resolution first, as slider changes do, then refines from the original.
    editor.beginTransaction();
    try { editor.updateFilter(look === 'original' ? null : { name: look as ImageFilterName, strength: editor.state.document.filter?.strength || 1 }); }
    catch (error) { editor.cancelTransaction(); throw error; }
    editor.commitTransaction();
    status(look === 'original' ? t.filterRemoved : format(t.filterApplied, { name: label }));
  }), listen);
  for (const button of backgroundButtons) {
    const name = button.dataset.background as keyof typeof backgroundLabels;
    if (name !== 'none' && !cropOnly) renderBackgroundThumbnail(button.querySelector('canvas')!, name);
    button.addEventListener('click', () => command(({ editor }) => {
      context.tool = 'background';
      // A new background keeps the current padding, corners, and shadow.
      editor.updateBackground(name === 'none' ? null : { ...defaultBackground, ...editor.state.document.background, name });
      viewport.refresh();
      status(name === 'none' ? t.backgroundRemoved : format(t.backgroundApplied, { name: t[backgroundLabels[name]] }));
    }), listen);
  }
  for (const strip of lookStrips) strip.addEventListener('scroll', syncStripFades, { ...listen, passive: true });

  return {
    sliders,
    syncStripFades,
    hasEdits(document: ImageDocument): boolean {
      return adjustmentControls.some(control => document.adjustments[control.key] !== control.neutral) ||
        document.filter !== null || document.background !== null;
    },
    /** Returns Finetune to its first adjustment, for a new or reverted image. */
    reset(): void { selectedAdjustment = adjustmentControls[0]!; },
    sync(busy: boolean): void {
      const state = context.session?.editor.state;
      const disabled = state === undefined || busy;
      for (const control of adjustmentControls) {
        control.button.disabled = disabled;
        control.button.setAttribute('aria-pressed', String(selectedAdjustment === control));
        control.button.toggleAttribute('data-changed', state !== undefined && state.document.adjustments[control.key] !== control.neutral);
        control.panel.dataset.selected = String(selectedAdjustment === control);
        control.slider.value = String(Math.round((state?.document.adjustments[control.key] ?? control.neutral) * 100));
        const relative = Number(control.slider.value) - control.neutral * 100;
        const displayed = control.key === 'exposure' ? `${(relative / 100).toFixed(2)} ${t.exposureUnit}` : String(relative);
        setText(control.value, `${relative > 0 ? '+' : ''}${displayed}`);
        control.slider.disabled = disabled;
        const position = (Number(control.slider.value) - Number(control.slider.min)) / (Number(control.slider.max) - Number(control.slider.min));
        const pct = position * 100;
        control.slider.style.setProperty('--range-start', `${Math.min(50, pct)}%`);
        control.slider.style.setProperty('--range-end', `${Math.max(50, pct)}%`);
        control.slider.setAttribute('aria-valuetext', format(control.valueText, { value: control.value.textContent ?? '' }));
        control.reset.disabled = disabled || state.document.adjustments[control.key] === control.neutral;
      }
      const filter = state?.document.filter ?? null;
      for (const button of lookButtons) {
        button.disabled = disabled;
        button.setAttribute('aria-pressed', String((filter?.name ?? 'original') === button.dataset.look));
      }
      strength.slider.disabled = disabled || filter === null;
      // Without a look there is no strength: the disabled slider rests at zero and shows a dash.
      const percent = filter === null ? 0 : Math.round(filter.strength * 100);
      strength.slider.value = String(percent);
      strength.slider.style.setProperty('--range-fill', `${percent}%`);
      strength.slider.setAttribute('aria-valuetext', filter === null ? t.noLook : format(t.strengthValue, { percent }));
      setText(strengthValue, filter === null ? '—' : `${percent}%`);
      const background = state?.document.background ?? null;
      for (const button of backgroundButtons) {
        button.disabled = disabled;
        button.setAttribute('aria-pressed', String((background?.name ?? 'none') === button.dataset.background));
      }
      for (const { key, slider, value, valueText } of backgroundControls) {
        slider.disabled = disabled || background === null;
        const percent = background === null ? 0 : Math.round(background[key] * 1000) / 10;
        slider.value = String(percent);
        slider.style.setProperty('--range-fill', `${percent / Number(slider.max) * 100}%`);
        slider.setAttribute('aria-valuetext', background === null ? t.noBackground : format(valueText, { percent }));
        setText(value, background === null ? '—' : `${percent}%`);
      }
      scheduleThumbnails();
      syncStripFades();
    },
    dispose(): void {
      if (thumbnailFrame !== null) cancelAnimationFrame(thumbnailFrame);
    },
  };
}
