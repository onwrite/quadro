/**
 * Draws a photo as a relief: one square per sampled pixel, raised by how bright it is.
 * Frames share one grid, so any frame can morph into any other, and drawing stops
 * whenever nothing moves.
 */

export const gridColumns = 340;
export const gridRows = 216;
const count = gridColumns * gridRows;

export interface ReliefFrame {
  /** gridColumns × gridRows RGBA pixels. */
  readonly pixels: Uint8ClampedArray;
  /** Width ÷ height of the image the pixels came from. */
  readonly aspect: number;
  /** Where a crop frame sits, as fractions of the image. Pixels outside it sink and dim. */
  readonly crop?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Fractions of the width and height taken by a background, which lies level around the image. */
  readonly inset?: { readonly x: number; readonly y: number };
  /** Marks the pixels an annotation painted, which float above the photo. */
  readonly marks?: Uint8Array;
  /** Shows one square for every four, twice the size, as after a resize to half. */
  readonly coarse?: boolean;
}

/** Eight values per point: x, y (up), z (toward the viewer), red, green, blue, alpha, size. */
const stride = 8;

function layOut(frame: ReliefFrame): Float32Array {
  const { pixels, aspect, crop, inset, marks, coarse } = frame;
  const points = new Float32Array(count * stride);
  // Every frame covers the same area, whatever its shape.
  const width = Math.sqrt(0.66 * aspect);
  const depth = width / aspect;

  const light = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    light[i] = (0.2126 * pixels[i * 4]! + 0.7152 * pixels[i * 4 + 1]! + 0.0722 * pixels[i * 4 + 2]!) / 255;
  }

  for (let row = 0; row < gridRows; row++) {
    for (let column = 0; column < gridColumns; column++) {
      const i = row * gridColumns + column;
      const u = (column + 0.5) / gridColumns;
      const v = (row + 0.5) / gridRows;

      // A small average keeps ridges and drops the photo's grain.
      let sum = 0;
      let samples = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const r = row + dy;
          const c = column + dx;
          if (r < 0 || c < 0 || r >= gridRows || c >= gridColumns) continue;
          sum += light[r * gridColumns + c]!;
          samples++;
        }
      }
      let height = (sum / samples) * 0.72 + light[i]! * 0.28;
      let alpha = 1;
      let size = 1;

      if (crop && (u < crop.x || u > crop.x + crop.width || v < crop.y || v > crop.y + crop.height)) {
        height = 0;
        alpha = 0.2;
      }
      if (inset && (u < inset.x || u > 1 - inset.x || v < inset.y || v > 1 - inset.y)) height = 0.42;
      if (marks?.[i]) height += 0.12;
      if (coarse) {
        if (row % 2 === 0 && column % 2 === 0) size = 1.9;
        else alpha = 0;
      }

      const at = i * stride;
      points[at] = (u - 0.5) * width;
      points[at + 1] = height;
      points[at + 2] = (v - 0.5) * depth;
      points[at + 3] = pixels[i * 4]!;
      points[at + 4] = pixels[i * 4 + 1]!;
      points[at + 5] = pixels[i * 4 + 2]!;
      points[at + 6] = alpha;
      points[at + 7] = size;
    }
  }
  return points;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Returns a function that morphs to a frame, or shows it at once without `animate`. */
export function createRelief(canvas: HTMLCanvasElement): (frame: ReliefFrame, animate: boolean) => void {
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const morphMs = 1100;
  const current = new Float32Array(count * stride);
  let from: Float32Array | null = null;
  let to: Float32Array | null = null;
  let frame: ReliefFrame | null = null;
  let morphStart = 0;
  let morphing = false;
  /** 0 is the flat photo seen from the front; 1 is the relief seen from its near edge. */
  let tilt = 0;
  let pointerX = 0;
  let pointerY = 0;
  let lookX = 0;
  let lookY = 0;
  let request = 0;
  let lastTick = 0;
  let onScreen = true;
  let image: ImageData | null = null;

  function resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    image = context.createImageData(canvas.width, canvas.height);
    schedule();
  }

  function morph(now: number): void {
    if (!from || !to) return;
    const progress = clamp((now - morphStart) / morphMs, 0, 1);
    // The change sweeps from the left edge to the right one.
    const sweep = 0.45;
    for (let column = 0; column < gridColumns; column++) {
      const t = ease(clamp(progress * (1 + sweep) - sweep * (column / gridColumns), 0, 1));
      for (let row = 0; row < gridRows; row++) {
        const at = (row * gridColumns + column) * stride;
        for (let k = 0; k < stride; k++) current[at + k] = from[at + k]! + (to[at + k]! - from[at + k]!) * t;
      }
    }
    morphing = progress < 1;
  }

  function draw(): void {
    if (!image || !to) return;
    const { width, height } = canvas;
    const pixels = new Uint32Array(image.data.buffer);
    pixels.fill(0);

    const narrow = canvas.clientWidth < 700;
    const pitch = tilt * (0.64 + lookY * 0.08);
    const yaw = tilt * (-0.17 + lookX * 0.12);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const distance = 1.5;
    const focal = narrow ? width * 1.6 : Math.min(width * 1.2, height * 2);
    const centerX = width * 0.5;
    const centerY = height * (narrow ? 0.4 : 0.42);
    const lift = 0.2 * tilt;
    const square = (focal / gridColumns) * 0.62;

    const project = (x: number, y: number, z: number): [number, number, number] => {
      const turnedX = x * cosYaw - z * sinYaw;
      const turnedZ = x * sinYaw + z * cosYaw;
      const up = y * lift * sinPitch - turnedZ * cosPitch;
      const near = turnedZ * sinPitch + y * lift * cosPitch;
      const scale = focal / (distance - near);
      return [centerX + turnedX * scale, centerY - up * scale, scale / focal];
    };

    // Rows run from the far edge to the near one, so nearer squares cover farther ones.
    for (let at = 0; at < current.length; at += stride) {
      const alpha = current[at + 6]!;
      if (alpha < 0.02) continue;
      const [x, y, scale] = project(current[at]!, current[at + 1]!, current[at + 2]!);
      const side = Math.max(1, Math.round(square * scale * current[at + 7]!));
      const left = Math.round(x - side / 2);
      const top = Math.round(y - side / 2);
      if (left < 0 || top < 0 || left + side >= width || top + side >= height) continue;
      const color = (Math.round(alpha * 255) << 24) | (current[at + 5]! << 16) | (current[at + 4]! << 8) | current[at + 3]!;
      for (let py = top; py < top + side; py++) {
        const start = py * width + left;
        for (let px = start; px < start + side; px++) pixels[px] = color;
      }
    }
    context.putImageData(image, 0, 0);

    if (frame?.crop && !morphing) drawCrop(frame.crop, frame.aspect, project);
  }

  function drawCrop(
    crop: NonNullable<ReliefFrame['crop']>,
    aspect: number,
    project: (x: number, y: number, z: number) => [number, number, number],
  ): void {
    const width = Math.sqrt(0.66 * aspect);
    const depth = width / aspect;
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => project(
      (crop.x + crop.width * u! - 0.5) * width, 0, (crop.y + crop.height * v! - 0.5) * depth,
    ));
    const ratio = canvas.width / canvas.clientWidth;
    context.strokeStyle = '#fff';
    context.fillStyle = '#fff';
    context.lineWidth = 1.5 * ratio;
    context.beginPath();
    for (const [x, y] of corners) context.lineTo(x, y);
    context.closePath();
    context.stroke();
    for (const [x, y] of corners) {
      context.beginPath();
      context.arc(x, y, 5 * ratio, 0, Math.PI * 2);
      context.fill();
    }
  }

  function tick(now: number): void {
    request = 0;
    if (!onScreen || !to) return;
    if (morphing) morph(now);
    // Time-based easing, so the camera moves the same at 60 and 120 frames a second.
    const elapsed = Math.min(now - lastTick, 50);
    lastTick = now;
    const follow = 1 - Math.exp(-elapsed / 260);
    tilt += (1 - tilt) * (1 - Math.exp(-elapsed / 420));
    lookX += (pointerX - lookX) * follow;
    lookY += (pointerY - lookY) * follow;
    if (1 - tilt < 0.001) tilt = 1;
    draw();
    const settled = tilt === 1 && Math.abs(pointerX - lookX) < 0.002 && Math.abs(pointerY - lookY) < 0.002;
    if (morphing || !settled) schedule();
  }

  function schedule(): void {
    if (request === 0) request = requestAnimationFrame(tick);
  }

  function movePointer(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
    pointerX = clamp(event.clientX / window.innerWidth, 0, 1) * 2 - 1;
    pointerY = clamp(event.clientY / window.innerHeight, 0, 1) * 2 - 1;
    if (onScreen) schedule();
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry!.isIntersecting;
    if (onScreen) schedule();
  }).observe(canvas);
  window.addEventListener('pointermove', movePointer, { passive: true });

  return (next, animate) => {
    const target = layOut(next);
    if (to && animate) {
      from = current.slice();
      morphStart = performance.now();
      morphing = true;
    } else {
      current.set(target);
      morphing = false;
      if (!animate) tilt = 1;
    }
    to = target;
    frame = next;
    schedule();
  };
}
