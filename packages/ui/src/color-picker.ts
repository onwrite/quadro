import { escapeHtml, format } from './labels.js';
import type { ImageEditorLabels } from './labels.js';
import { handleKey, keyHandled } from './keys.js';

const palette = [
  ['white', '#ffffff'], ['silver', '#d4d4d4'], ['gray', '#888888'], ['black', '#000000'],
  ['navy', '#153858'], ['blue', '#087bdf'], ['sky', '#7ddcf7'], ['turquoise', '#31c2c4'], ['teal', '#1de0bc'],
  ['green', '#3f9974'], ['lime', '#31c844'], ['yellow', '#ffdf28'], ['orange', '#ff861b'],
  ['red', '#ff4444'], ['rose', '#9f205a'], ['pink', '#f210ad'], ['purple', '#9378ff'],
] as const satisfies readonly (readonly [keyof ImageEditorLabels, string])[];

export function colorPicker(key: string, name: string, initial: string, t: ImageEditorLabels): string {
  const label = escapeHtml(name);
  const named = (template: string): string => escapeHtml(format(template, { color: name }));
  return `<div class="color-control" data-color-picker="${key}">
    <span class="color-label">${label}</span>
    <button data-color-trigger type="button" class="color-trigger" aria-label="${label}" aria-haspopup="dialog" aria-expanded="false" style="--picked-color: ${initial}"><span class="color-chip"></span><span data-color-label>${initial}</span></button>
    <div data-color-popover class="color-popover" popover="auto" role="dialog" aria-label="${named(t.colorPicker)}">
      <div data-color-field class="color-field" role="group" aria-label="${named(t.colorField)}">
        <span data-color-handle class="color-handle"></span>
        <input data-color-saturation class="sr-only" type="range" min="0" max="100" value="100" aria-label="${named(t.colorSaturation)}" />
        <input data-color-brightness class="sr-only" type="range" min="0" max="100" value="100" aria-label="${named(t.colorBrightness)}" />
      </div>
      <div class="color-popover-body">
        <label class="color-slider-label">${escapeHtml(t.hue)}<input data-color-hue class="color-range hue-range" type="range" min="0" max="360" value="0" aria-label="${named(t.colorHue)}" /></label>
        <label class="color-slider-label">${escapeHtml(t.opacity)}<span data-color-alpha-label>100%</span><input data-${key}-alpha data-color-alpha class="color-range alpha-range" type="range" min="0" max="100" value="100" aria-label="${named(t.colorOpacity)}" /></label>
        <label class="color-hex-label">${escapeHtml(t.hex)}<input data-${key}-color data-color-hex aria-label="${named(t.colorHex)}" type="text" value="${initial}" pattern="#[0-9a-fA-F]{6}" maxlength="7" spellcheck="false" autocomplete="off" required /></label>
        <p class="palette-label">${escapeHtml(t.palette)}</p>
        <div class="color-palette" role="group" aria-label="${named(t.colorPalette)}"><button data-color-transparent class="transparent-swatch" type="button" aria-label="${escapeHtml(t.transparent)}" title="${escapeHtml(t.transparent)}"></button>${palette.map(([swatch, hex]) => `<button data-color-swatch="${hex}" type="button" aria-label="${escapeHtml(t[swatch])}" aria-pressed="false" title="${escapeHtml(t[swatch])}" style="--swatch: ${hex}"></button>`).join('')}</div>
      </div>
    </div>
  </div>`;
}

function rgbToHsv(hex: string): { hue: number; saturation: number; brightness: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  return { hue: (hue * 60 + 360) % 360, saturation: max === 0 ? 0 : delta / max, brightness: max };
}

function hsvToHex(hue: number, saturation: number, brightness: number): string {
  const channel = (offset: number): string => {
    const k = (offset + hue / 60) % 6;
    const value = brightness * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return '#' + channel(5) + channel(3) + channel(1);
}

/** Color inputs remain the edit boundary; HSV and popup state stay inside the UI. */
export function bindColorPicker(control: HTMLElement, finish: (commit: boolean) => void) {
  const trigger = control.querySelector<HTMLButtonElement>('[data-color-trigger]')!;
  const popover = control.querySelector<HTMLElement>('[data-color-popover]')!;
  const field = control.querySelector<HTMLElement>('[data-color-field]')!;
  const handle = control.querySelector<HTMLElement>('[data-color-handle]')!;
  const hex = control.querySelector<HTMLInputElement>('[data-color-hex]')!;
  const alpha = control.querySelector<HTMLInputElement>('[data-color-alpha]')!;
  const hue = control.querySelector<HTMLInputElement>('[data-color-hue]')!;
  const saturation = control.querySelector<HTMLInputElement>('[data-color-saturation]')!;
  const brightness = control.querySelector<HTMLInputElement>('[data-color-brightness]')!;
  const swatches = [...control.querySelectorAll<HTMLButtonElement>('[data-color-swatch]')];
  const events = new AbortController();
  let lastHex = '';
  let hsv = rgbToHsv(hex.value);
  let pointer: { id: number; target: HTMLElement } | null = null;
  let canceled: { id: number; hex: string; alpha: string } | null = null;

  function sync(): void {
    trigger.disabled = hex.matches(':disabled');
    if (trigger.disabled || control.closest('fieldset')?.hidden) close();
    if (/^#[0-9a-f]{6}$/i.test(hex.value) && hex.value !== lastHex) {
      const next = rgbToHsv(hex.value);
      // Preserve the chosen hue through white/black so the next drag stays useful.
      hsv = { ...next, hue: next.saturation === 0 ? hsv.hue : next.hue };
      lastHex = hex.value;
    }
    const opaque = hsvToHex(hsv.hue, hsv.saturation, hsv.brightness);
    const color = `rgb(${parseInt(opaque.slice(1, 3), 16)} ${parseInt(opaque.slice(3, 5), 16)} ${parseInt(opaque.slice(5, 7), 16)} / ${Number(alpha.value) / 100})`;
    trigger.style.setProperty('--picked-color', color);
    trigger.style.setProperty('--opaque-color', opaque);
    control.querySelector('[data-color-label]')!.textContent = hex.value.toUpperCase();
    field.style.setProperty('--pure-hue', `hsl(${hsv.hue} 100% 50%)`);
    handle.style.left = `clamp(9px, ${hsv.saturation * 100}%, calc(100% - 9px))`;
    handle.style.top = `clamp(9px, ${(1 - hsv.brightness) * 100}%, calc(100% - 9px))`;
    hue.value = String(hsv.hue);
    hue.style.setProperty('--thumb-color', `hsl(${hsv.hue} 100% 50%)`);
    saturation.value = String(hsv.saturation * 100);
    brightness.value = String(hsv.brightness * 100);
    alpha.style.setProperty('--opaque-color', opaque);
    control.querySelector('[data-color-alpha-label]')!.textContent = `${Math.round(Number(alpha.value))}%`;
    for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch.dataset.colorSwatch === hex.value.toLowerCase()));
  }

  function publish(): void {
    hex.value = lastHex = hsvToHex(hsv.hue, hsv.saturation, hsv.brightness);
    sync();
    hex.dispatchEvent(new Event('input'));
  }

  function release(commit: boolean): void {
    const current = pointer;
    pointer = null;
    if (current?.target.hasPointerCapture(current.id)) current.target.releasePointerCapture(current.id);
    finish(commit);
    if (!commit && current) canceled = { id: current.id, hex: hex.value, alpha: alpha.value };
  }

  function close(): void {
    if (popover.matches(':popover-open')) popover.hidePopover();
  }

  function position(): void {
    const bounds = trigger.getBoundingClientRect();
    popover.style.maxHeight = '';
    const box = popover.getBoundingClientRect();
    const viewport = control.ownerDocument.documentElement;
    // Open beside the control's group when it fits, so the picker never covers the other fields.
    const group = control.closest('fieldset')?.getBoundingClientRect() ?? bounds;
    let left: number, top: number;
    if (group.left - box.width - 12 >= 8 || group.right + box.width + 12 <= viewport.clientWidth - 8) {
      left = group.left - box.width - 12 >= 8 ? group.left - box.width - 12 : group.right + 12;
      top = Math.max(8, Math.min(viewport.clientHeight - box.height - 8, bounds.top - 12));
    } else {
      const above = Math.max(0, bounds.top - 16);
      const below = Math.max(0, viewport.clientHeight - bounds.bottom - 16);
      const useBelow = below >= box.height || (above < box.height && below > above);
      // Scroll the picker when neither side fits; don't cover the other triggers.
      popover.style.maxHeight = `${useBelow ? below : above}px`;
      const height = popover.getBoundingClientRect().height;
      left = Math.max(8, Math.min(viewport.clientWidth - box.width - 8, bounds.right - box.width));
      top = useBelow ? bounds.bottom + 8 : bounds.top - height - 8;
    }
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  const listen = { signal: events.signal };
  // Native ranges can emit a final input/change after Escape or lost capture.
  for (const type of ['input', 'change']) control.addEventListener(type, event => {
    if (!canceled) return;
    event.stopImmediatePropagation();
    hex.value = canceled.hex;
    alpha.value = canceled.alpha;
    sync();
  }, { ...listen, capture: true });
  control.addEventListener('pointerdown', () => { canceled = null; }, { ...listen, capture: true });
  control.addEventListener('keydown', event => { if (!event.repeat && event.key !== 'Escape') canceled = null; }, { ...listen, capture: true });
  control.ownerDocument.defaultView?.addEventListener('pointerup', event => {
    if (pointer?.id === event.pointerId) release(true);
    const previous = canceled;
    if (previous?.id === event.pointerId) setTimeout(() => { if (canceled === previous) canceled = null; }, 0);
  }, listen);
  trigger.addEventListener('click', () => {
    if (popover.matches(':popover-open')) close();
    else { sync(); popover.showPopover(); position(); }
  }, listen);
  popover.addEventListener('beforetoggle', event => {
    const open = (event as ToggleEvent).newState === 'open';
    trigger.setAttribute('aria-expanded', String(open));
    if (!open) release(true);
  }, listen);
  field.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || pointer) return;
    saturation.focus({ preventScroll: true });
    pointer = { id: event.pointerId, target: field };
    field.setPointerCapture(event.pointerId);
    updateField(event);
    event.preventDefault();
  }, listen);
  function updateField(event: PointerEvent): void {
    if (pointer?.id !== event.pointerId || pointer.target !== field) return;
    if (event.type === 'pointermove' && (event.buttons & 1) === 0) { release(false); return; }
    const box = field.getBoundingClientRect();
    hsv.saturation = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    hsv.brightness = 1 - Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    publish();
  }
  field.addEventListener('pointermove', updateField, listen);
  field.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    updateField(event);
    release(true);
  }, listen);
  for (const range of [hue, saturation, brightness, alpha]) {
    range.addEventListener('pointerdown', event => {
      if (event.isPrimary && event.button === 0 && !pointer) {
        pointer = { id: event.pointerId, target: range };
        // Leave native range tracking to the browser; explicit capture interrupts WebKit drags.
      }
    }, listen);
    range.addEventListener('input', () => {
      if (range === hue) hsv.hue = Number(hue.value);
      else if (range === saturation) hsv.saturation = Number(saturation.value) / 100;
      else if (range === brightness) hsv.brightness = Number(brightness.value) / 100;
      else { sync(); return; }
      publish();
    }, listen);
    range.addEventListener('change', () => { if (!pointer) finish(true); }, listen);
    range.addEventListener('pointerup', event => { if (pointer?.id === event.pointerId) release(true); }, listen);
    range.addEventListener('blur', () => { if (!pointer) finish(true); }, listen);
  }
  for (const swatch of swatches) swatch.addEventListener('click', () => {
    hex.value = swatch.dataset.colorSwatch!;
    sync();
    hex.dispatchEvent(new Event('input'));
    finish(true);
  }, listen);
  control.querySelector('[data-color-transparent]')!.addEventListener('click', () => {
    alpha.value = '0';
    alpha.dispatchEvent(new Event('input'));
    sync();
    finish(true);
  }, listen);
  const abort = (event: PointerEvent): void => { if (pointer?.id === event.pointerId) release(false); };
  popover.addEventListener('pointercancel', abort, listen);
  popover.addEventListener('lostpointercapture', abort, listen);
  function escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.isComposing) return;
    handleKey(event);
    release(false);
    close();
    trigger.focus({ preventScroll: true });
  }
  popover.addEventListener('keydown', escape, { ...listen, capture: true });
  // WebKit can leave a dragged range unfocused; only its pointer owner handles Escape.
  control.ownerDocument.defaultView?.addEventListener('keydown', event => {
    if (pointer && !keyHandled(event)) escape(event);
  }, { ...listen, capture: true });
  control.ownerDocument.defaultView?.addEventListener('blur', () => { if (pointer) release(false); }, listen);
  control.ownerDocument.defaultView?.addEventListener('resize', () => { if (popover.matches(':popover-open')) { release(false); close(); } }, listen);
  sync();
  return { get isInteracting(): boolean { return pointer !== null; }, sync, close,
    dispose(): void { events.abort(); release(false); close(); } };
}
