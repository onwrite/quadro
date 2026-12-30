import {
  addAnnotation, createImageDocument, identityMatrix, planImageTransform, updateImageAdjustments,
  updateImageBackground, updateImageFilter, updateImageGeometry,
} from '@onwrite/quadro-core';
import type { ImageDocument } from '@onwrite/quadro-core';
import { createCanvasRenderer } from '@onwrite/quadro-browser';
import type { CanvasRenderer } from '@onwrite/quadro-browser';
import photoUrl from './assets/small/alpine-lake.jpg';
import { createRelief, gridColumns, gridRows } from './relief.js';
import type { ReliefFrame } from './relief.js';

/** The part of the photo the Crop step keeps, as fractions of it. */
const crop = { x: 0.24, y: 0.14, width: 0.76, height: 0.6 };
/** The Background step's padding, as a fraction of the crop's shorter side. */
const padding = 0.09;
const stepMs = 2800;

type Pixels = Pick<ReliefFrame, 'pixels' | 'aspect'>;

/** The hero's edits: one Quadro document per step, each built on the one before. */
function editSteps(width: number, height: number): ImageDocument[] {
  const original = createImageDocument({ id: 'hero', width, height });
  const cropped = updateImageGeometry(original, {
    crop: { x: crop.x * width, y: crop.y * height, width: crop.width * width, height: crop.height * height },
  });
  const tuned = updateImageAdjustments(cropped, { contrast: 1.4 });
  const filtered = updateImageFilter(tuned, { name: 'film', strength: 1 });
  const framed = updateImageBackground(filtered, { name: 'violet', padding, cornerRadius: 0.05, shadow: 0.6 });
  const output = planImageTransform(framed).outputSize;
  // A loop drawn around the peak, not quite closing on itself, as a hand would.
  const points = Array.from({ length: 30 }, (_, index) => {
    const angle = -2.2 + (index / 29) * Math.PI * 2.15;
    const drift = 1 + index * 0.004;
    return {
      x: output.width * (0.79 + Math.cos(angle) * 0.13 * drift),
      y: output.height * (0.5 + Math.sin(angle) * 0.2 * drift),
    };
  });
  const annotated = addAnnotation(framed, {
    type: 'path', id: 'loop', points, transform: identityMatrix(), opacity: 1,
    stroke: { color: { r: 255, g: 255, b: 255, a: 1 }, width: output.width * 0.011 },
  });
  return [original, cropped, tuned, filtered, framed, annotated];
}

/** Samples what Quadro renders for a document onto the relief's grid. */
function samplePixels(renderer: CanvasRenderer, document: ImageDocument): Pixels {
  const { outputSize } = planImageTransform(document);
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = gridColumns;
  canvas.height = gridRows;
  renderer.render(canvas, document, {
    outputToCanvas: { a: gridColumns / outputSize.width, b: 0, c: 0, d: gridRows / outputSize.height, e: 0, f: 0 },
  });
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, gridColumns, gridRows);
  return { pixels: data, aspect: outputSize.width / outputSize.height };
}

/** The pixels that differ between two renders of the same size: what an annotation painted. */
function changedPixels(before: Pixels, after: Pixels): Uint8Array {
  return Uint8Array.from({ length: gridColumns * gridRows }, (_, index) => {
    const at = index * 4;
    const change = [0, 1, 2].reduce((sum, channel) => sum + Math.abs(before.pixels[at + channel]! - after.pixels[at + channel]!), 0);
    return change > 60 ? 1 : 0;
  });
}

/** Renders each step the first time it is shown, so the page never waits for all of them. */
function createFrames(photo: ImageBitmap): (step: number) => ReliefFrame {
  const documents = editSteps(photo.width, photo.height);
  const renderer = createCanvasRenderer('hero', photo);
  const rendered = new Map<number, Pixels>();
  const pixelsOf = (step: number): Pixels => {
    let pixels = rendered.get(step);
    if (!pixels) {
      pixels = samplePixels(renderer, documents[step]!);
      rendered.set(step, pixels);
    }
    return pixels;
  };
  const framed = planImageTransform(documents[4]!).outputSize;
  const inset = {
    x: (1 - (crop.width * photo.width) / framed.width) / 2,
    y: (1 - (crop.height * photo.height) / framed.height) / 2,
  };
  return (step) => {
    if (step === 1) return { ...pixelsOf(0), crop };
    if (step < 4) return pixelsOf(step);
    if (step === 4) return { ...pixelsOf(4), inset };
    return { ...pixelsOf(5), inset, marks: changedPixels(pixelsOf(4), pixelsOf(5)), coarse: step === 6 };
  };
}

/** Runs the hero: the photo's relief and the edit history under it. */
export async function startHero(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-relief]')!;
  const history = document.querySelector<HTMLElement>('[data-history]')!;
  const list = history.querySelector<HTMLElement>('ol')!;
  const steps = [...history.querySelectorAll<HTMLButtonElement>('[data-step]')];
  const play = history.querySelector<HTMLButtonElement>('[data-history-play]')!;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const response = await fetch(photoUrl);
  if (!response.ok) throw new Error(`Unable to load the hero photo (${response.status}).`);
  // The grid holds 340 pixels across, so a small photo is enough and quick to edit.
  const photo = await createImageBitmap(await response.blob(), { resizeWidth: 560, resizeQuality: 'high' });
  const frameFor = createFrames(photo);
  const showFrame = createRelief(canvas);
  let current = 0;
  let timer = 0;

  function show(step: number): void {
    current = step;
    showFrame(frameFor(step), !reducedMotion.matches);
    for (const [index, button] of steps.entries()) {
      if (index === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.toggleAttribute('data-applied', index < step);
    }
    // On narrow screens the steps scroll sideways: keep the current one in view.
    if (list.scrollWidth > list.clientWidth) {
      const item = steps[step]!.parentElement!;
      list.scrollTo({ left: item.offsetLeft - list.offsetLeft, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }

  function labelPlay(text: string): void {
    play.textContent = text;
    play.setAttribute('aria-label', `${text} the edits`);
  }

  function pause(): void {
    window.clearInterval(timer);
    timer = 0;
    labelPlay('Play');
  }

  function start(): void {
    if (current === steps.length - 1) show(0);
    labelPlay('Pause');
    timer = window.setInterval(() => {
      // Wait for the reader rather than play to nobody.
      if (document.hidden || canvas.getBoundingClientRect().bottom < 0) return;
      show(current + 1);
      if (current === steps.length - 1) pause();
    }, stepMs);
  }

  for (const [index, button] of steps.entries()) {
    button.addEventListener('click', () => {
      pause();
      show(index);
    });
  }
  play.addEventListener('click', () => (timer ? pause() : start()));

  show(0);
  if (!reducedMotion.matches) start();
}
