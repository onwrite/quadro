import type { Size } from '@image-editor/core';

/** Demo form drafts do not change the document until Apply or Reset. */
export function bindOutputSize(form: HTMLFormElement, apply: (size: Size | null) => void) {
  const controls = form.querySelector('fieldset')!;
  const width = form.querySelector<HTMLInputElement>('[data-output-width]')!;
  const height = form.querySelector<HTMLInputElement>('[data-output-height]')!;
  const lock = form.querySelector<HTMLInputElement>('[data-aspect-lock]')!;
  const events = new AbortController();
  const listen = { signal: events.signal };
  let sourceId: string | null = null;
  let output: Size | null = null;
  let ratio: Size = { width: 1, height: 1 };
  const valid = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

  function read(): Size | null {
    return valid(width.valueAsNumber) && valid(height.valueAsNumber)
      ? { width: width.valueAsNumber, height: height.valueAsNumber } : null;
  }

  for (const field of [width, height]) {
    field.max = String(Number.MAX_SAFE_INTEGER);
    field.addEventListener('input', () => {
      if (!lock.checked || !valid(field.valueAsNumber)) return;
      const other = field === width ? height : width;
      const factor = field === width ? ratio.height / ratio.width : ratio.width / ratio.height;
      // Keep the captured ratio rather than accumulating whole-pixel rounding errors.
      other.value = String(Math.max(1, Math.round(field.valueAsNumber * factor)));
    }, listen);
  }
  lock.addEventListener('change', () => { if (lock.checked) ratio = read() ?? ratio; }, listen);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (controls.disabled) return;
    const size = read();
    if (size) apply(size);
    else form.reportValidity();
  }, listen);
  form.querySelector('[data-output-reset]')!.addEventListener('click', () => {
    if (!controls.disabled) apply(null);
  }, listen);

  return {
    update(id: string, size: Size, reset = false): void {
      if (sourceId !== id) { lock.checked = true; reset = true; }
      if (reset || output?.width !== size.width || output.height !== size.height) {
        width.value = String(size.width);
        height.value = String(size.height);
        ratio = size;
      }
      sourceId = id;
      output = size;
    },
    dispose(): void { events.abort(); },
  };
}
