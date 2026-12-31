import { planImageTransform, updateImageGeometry } from '@onwrite/quadro-core';
import type { ImageDocument, Size } from '@onwrite/quadro-core';

/** The output's size before Resize: what the crop and background give on their own. */
export function naturalOutputSize(document: ImageDocument): Size {
  return planImageTransform(
    document.geometry.outputSize === null ? document : updateImageGeometry(document, { outputSize: null }),
  ).outputSize;
}

/** Commits a complete size on Enter, change, or after a brief typing pause; unfinished input stays local. */
export function bindOutputSize(form: HTMLFormElement, apply: (size: Size | null) => void) {
  const controls = form.querySelector('fieldset')!;
  const width = form.querySelector<HTMLInputElement>('[data-output-width]')!;
  const height = form.querySelector<HTMLInputElement>('[data-output-height]')!;
  const lock = form.querySelector<HTMLInputElement>('[data-aspect-lock]')!;
  const events = new AbortController();
  const listen = { signal: events.signal };
  const autoCommitDelay = 450;
  let sourceId: string | null = null;
  let output: Size | null = null;
  let ratio: Size = { width: 1, height: 1 };
  let applying = false;
  let timer: number | null = null;
  const valid = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

  function cancelTimer(): void {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function read(): Size | null {
    return valid(width.valueAsNumber) && valid(height.valueAsNumber)
      ? { width: width.valueAsNumber, height: height.valueAsNumber } : null;
  }

  function commit(report = false): boolean {
    cancelTimer();
    if (controls.disabled) return false;
    const size = read();
    if (!size || !form.checkValidity()) {
      if (report) form.reportValidity();
      return false;
    }
    applying = true;
    try { apply(size); }
    finally { applying = false; }
    return true;
  }

  function scheduleCommit(): void {
    cancelTimer();
    const size = read();
    if (!size || (output && size.width === output.width && size.height === output.height)) return;
    timer = window.setTimeout(() => {
      timer = null;
      const current = read();
      if (!current || (output && current.width === output.width && current.height === output.height)) return;
      commit(false);
    }, autoCommitDelay);
  }

  for (const field of [width, height]) {
    field.max = String(Number.MAX_SAFE_INTEGER);
    field.addEventListener('input', () => {
      if (lock.checked && valid(field.valueAsNumber)) {
        const other = field === width ? height : width;
        const factor = field === width ? ratio.height / ratio.width : ratio.width / ratio.height;
        // Keep the captured ratio rather than accumulating whole-pixel rounding errors.
        other.value = String(Math.max(1, Math.round(field.valueAsNumber * factor)));
      }
      scheduleCommit();
    }, listen);
    field.addEventListener('change', () => commit(), listen);
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); commit(true); }
    }, listen);
  }
  lock.addEventListener('change', () => {
    cancelTimer();
    if (lock.checked) ratio = read() ?? ratio;
  }, listen);
  form.addEventListener('submit', event => {
    event.preventDefault();
    commit(true);
  }, listen);

  return {
    commit,
    update(id: string, size: Size, reset = false): void {
      if (sourceId !== id) { lock.checked = true; reset = true; }
      if (reset || applying || output?.width !== size.width || output.height !== size.height) {
        cancelTimer();
        width.value = String(size.width);
        height.value = String(size.height);
        if (reset || !applying) ratio = size;
      }
      sourceId = id;
      output = size;
    },
    dispose(): void {
      cancelTimer();
      events.abort();
    },
  };
}
