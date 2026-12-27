import type { ImageBackgroundName } from '@onwrite/quadro-core';

type Rgb = readonly [r: number, g: number, b: number];
/** A soft spot of color: its center and radius as fractions of the background, and its peak opacity. */
type Glow = readonly [x: number, y: number, radius: number, color: Rgb, opacity: number];
interface Recipe {
  /** A diagonal blend from the top left to the bottom right. */
  readonly base: readonly [Rgb, Rgb];
  /** Painted over the base in order. */
  readonly glows: readonly Glow[];
}

// Drawn from recipes rather than image files, so backgrounds add no assets and stay sharp at any size.
const recipes: Record<ImageBackgroundName, Recipe> = {
  cobalt: { base: [[38, 16, 150], [92, 112, 196]], glows: [
    [0.95, 0.05, 0.6, [74, 104, 240], 0.95], [0.02, 0.38, 0.42, [122, 84, 214], 0.9],
    [0.5, 1.02, 0.5, [6, 10, 92], 0.95], [0.02, 0.8, 0.36, [24, 52, 190], 0.9], [1, 0.72, 0.4, [158, 170, 226], 0.85],
  ] },
  aurora: { base: [[8, 32, 58], [10, 74, 92]], glows: [
    [0.2, 0.1, 0.6, [28, 178, 150], 0.9], [0.85, 0.25, 0.5, [58, 96, 208], 0.85],
    [0.6, 0.95, 0.6, [96, 220, 160], 0.7], [0.05, 0.95, 0.45, [40, 40, 120], 0.8],
  ] },
  violet: { base: [[92, 52, 214], [186, 120, 240]], glows: [
    [0.1, 0.9, 0.6, [58, 30, 160], 0.9], [0.9, 0.1, 0.55, [240, 150, 226], 0.9], [0.55, 0.5, 0.4, [134, 104, 255], 0.7],
  ] },
  sunset: { base: [[255, 122, 84], [142, 44, 140]], glows: [
    [0.1, 0.05, 0.6, [255, 190, 96], 0.95], [0.95, 0.4, 0.5, [236, 62, 116], 0.9], [0.3, 1, 0.6, [84, 36, 132], 0.9],
  ] },
  peach: { base: [[255, 226, 204], [255, 190, 190]], glows: [
    [0.9, 0.1, 0.55, [255, 206, 150], 0.9], [0.1, 0.9, 0.55, [250, 176, 208], 0.85], [0.5, 0.45, 0.35, [255, 240, 226], 0.7],
  ] },
  mint: { base: [[196, 240, 222], [140, 212, 220]], glows: [
    [0.1, 0.1, 0.5, [226, 250, 214], 0.9], [0.9, 0.85, 0.6, [112, 186, 224], 0.85], [0.15, 0.95, 0.45, [122, 220, 186], 0.8],
  ] },
  graphite: { base: [[64, 66, 76], [24, 25, 31]], glows: [
    [0.85, 0.1, 0.55, [98, 102, 118], 0.7], [0.15, 0.95, 0.5, [14, 14, 18], 0.8],
  ] },
  paper: { base: [[250, 249, 246], [228, 227, 224]], glows: [
    [0.15, 0.1, 0.5, [255, 255, 255], 0.9], [0.9, 0.95, 0.5, [214, 214, 216], 0.6],
  ] },
};

/** @internal Fills the unit square, under the context's transform, with a background. */
export function fillBackground(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, name: ImageBackgroundName): void {
  const { base, glows } = recipes[name];
  const style = ([r, g, b]: Rgb, alpha: number): string => `rgba(${r}, ${g}, ${b}, ${alpha})`;
  const blend = context.createLinearGradient(0, 0, 1, 1);
  blend.addColorStop(0, style(base[0], 1));
  blend.addColorStop(1, style(base[1], 1));
  context.fillStyle = blend;
  context.fillRect(0, 0, 1, 1);
  // Later fills would thicken the antialiased edge of a fractionally placed square, so they
  // only color what the base covered.
  context.globalCompositeOperation = 'source-atop';
  for (const [x, y, radius, color, opacity] of glows) {
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    // Smoothstep falloff: a linear one shows a visible ring where the glow ends.
    for (let stop = 0; stop <= 8; stop++) {
      const t = stop / 8;
      glow.addColorStop(t, style(color, opacity * (1 - t * t * (3 - 2 * t))));
    }
    context.fillStyle = glow;
    context.fillRect(0, 0, 1, 1);
  }
  context.globalCompositeOperation = 'source-over';
}

/** Fills a small caller-sized canvas with a background, for choosing one. */
export function renderBackgroundThumbnail(target: HTMLCanvasElement | OffscreenCanvas, name: ImageBackgroundName): void {
  const context = 'convertToBlob' in target ? target.getContext('2d') : target.getContext('2d');
  if (context === null) throw new Error('A Canvas 2D context is unavailable.');
  context.setTransform(target.width, 0, 0, target.height, 0, 0);
  fillBackground(context, name);
  context.setTransform(1, 0, 0, 1, 0, 0);
}
