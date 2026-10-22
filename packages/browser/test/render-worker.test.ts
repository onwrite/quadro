import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImageDocument, identityMatrix, updateImageAdjustments, updateImageGeometry } from '@onwrite/quadro-core';
import type { ImageDocument } from '@onwrite/quadro-core';
import { createCanvasRenderer, createEditorController } from '../src/index.js';
import { createRenderWorker } from '../src/render-worker.js';
import type { RenderWorkerRequest, RenderWorkerResponse } from '../src/render-worker-protocol.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function target(width = 4, height = 4): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  return canvas;
}

function pixels(canvas: HTMLCanvasElement): number[] {
  return Array.from(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data);
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(blob);
  try {
    const canvas = target(image.width, image.height); canvas.getContext('2d')!.drawImage(image, 0, 0); return canvas;
  } finally { image.close(); }
}

async function fixture() {
  const source = target();
  source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray([
    80, 120, 160, 255, 200, 100, 40, 255, 100, 150, 200, 128, 0, 0, 0, 0,
    60, 90, 120, 255, 90, 60, 30, 255, 255, 255, 255, 255, 255, 0, 0, 255,
    30, 60, 90, 255, 150, 100, 50, 255, 0, 0, 255, 255, 0, 255, 0, 255,
    20, 40, 60, 255, 100, 50, 150, 255, 10, 20, 30, 255, 0, 0, 0, 0,
  ]), 4, 4), 0, 0);
  const image = await createImageBitmap(source);
  const document = createImageDocument({ id: 'worker', width: 4, height: 4 }, {}, [{
    type: 'rectangle', id: 'shape', rect: { x: 1, y: 1, width: 1, height: 2 }, transform: identityMatrix(),
    opacity: 1, fill: { r: 25, g: 50, b: 75, a: 1 }, stroke: null,
  }]);
  cleanup.push(() => image.close());
  return { image, document };
}

/** Uses actual workers and transferable frames; only their delivery is held for race tests. */
function gateWorker() {
  const NativeWorker = globalThis.Worker;
  const frames: { worker: Worker; response: Extract<RenderWorkerResponse, { type: 'preview' }> }[] = [];
  const sent: RenderWorkerRequest[] = [];
  const workers: Worker[] = [];
  let releasing = false;
  let terminations = 0;
  vi.stubGlobal('Worker', class extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      workers.push(this);
      this.addEventListener('message', (event: MessageEvent<RenderWorkerResponse>) => {
        if (!releasing && event.data.type === 'preview') {
          event.stopImmediatePropagation();
          frames.push({ worker: this, response: event.data });
        }
      });
    }
    override postMessage(message: RenderWorkerRequest, transferOrOptions?: Transferable[] | StructuredSerializeOptions): void {
      sent.push(message);
      if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
      else super.postMessage(message, transferOrOptions);
    }
    override terminate(): void { terminations++; super.terminate(); }
  });
  cleanup.push(() => {
    for (const { response } of frames.splice(0)) response.image.close();
    for (const worker of workers) NativeWorker.prototype.terminate.call(worker);
  });
  return {
    frames, sent, workers, get terminations() { return terminations; },
    release(): ImageBitmap {
      const frame = frames.shift();
      if (!frame) throw new Error('No worker frame is waiting.');
      releasing = true;
      try { frame.worker.dispatchEvent(new MessageEvent('message', { data: frame.response })); }
      finally { releasing = false; }
      return frame.response.image;
    },
  };
}

describe('background image rendering', () => {
  it.each(['saturation', 'exposure'] as const)('presents %s progress during a gesture, coalesces new values, and refines its final document', async key => {
    const gate = gateWorker();
    const { image, document } = await fixture();
    const editor = createEditorController(document, image);
    cleanup.push(() => editor.dispose());
    const canvas = target();
    editor.setPreview(canvas);
    await expect.poll(() => pixels(canvas)[0]).toBe(80);
    editor.beginTransaction();
    editor.updateAdjustments({ [key]: 0.5 });
    await expect.poll(() => gate.frames.length, { timeout: 5000 }).toBe(1);
    for (const value of [0.6, 0.7, 0.8]) editor.updateAdjustments({ [key]: value });
    const first = gate.release();
    await expect.poll(() => first.width).toBe(0);
    expect(pixels(canvas)[0]).toBe(key === 'exposure' ? 95 : 99); // Show progress instead of dropping every frame during input.
    await expect.poll(() => gate.frames.length).toBe(1);
    const previews = gate.sent.filter(request => request.type === 'preview');
    expect(previews).toHaveLength(2);
    expect(previews.at(-1)).toMatchObject({ interactive: true, document: { adjustments: { [key]: 0.8 } } });
    editor.updateAdjustments({ [key]: 0.9 });
    editor.commitTransaction();
    gate.release();
    await expect.poll(() => gate.frames.length).toBe(1);
    expect(gate.sent.filter(request => request.type === 'preview').at(-1)).toMatchObject({
      interactive: true, document: { adjustments: { [key]: 0.9 } },
    });
    gate.release();
    await expect.poll(() => pixels(canvas)[0]).toBe(key === 'exposure' ? 108 : 84);
    await expect.poll(() => gate.frames.length).toBe(1);
    expect(gate.sent.filter(request => request.type === 'preview').at(-1)).toMatchObject({ interactive: false });
    gate.release();
    await expect.poll(() => gate.frames.length).toBe(0);
    expect(editor.state.canUndo).toBe(true);
    editor.undo();
    await expect.poll(() => pixels(canvas)[0]).toBe(80);
  });

  it('rejects progress from a previous gesture or changed geometry while another gesture is active', async () => {
    const gate = gateWorker();
    const { image, document } = await fixture();
    const editor = createEditorController(document, image);
    cleanup.push(() => editor.dispose());
    const canvas = target();
    editor.setPreview(canvas);
    await expect.poll(() => pixels(canvas)[0]).toBe(80);
    editor.beginTransaction(); editor.updateAdjustments({ brightness: 0.5 });
    // Worker module startup has no sub-second timing contract.
    await expect.poll(() => gate.frames.length, { timeout: 5000 }).toBe(1);
    editor.commitTransaction();
    editor.beginTransaction(); editor.updateAdjustments({ brightness: 0.8 });
    const previous = gate.release();
    await expect.poll(() => previous.width).toBe(0);
    expect(pixels(canvas)[0]).toBe(80);
    await expect.poll(() => gate.frames.length).toBe(1);
    editor.updateGeometry({ flipX: true });
    const oldGeometry = gate.release();
    await expect.poll(() => oldGeometry.width).toBe(0);
    expect(pixels(canvas)[0]).toBe(80);
    await expect.poll(() => gate.frames.length).toBe(1);
    gate.release();
    const direct = createCanvasRenderer('worker', image);
    cleanup.push(() => direct.dispose());
    const expected = target(); direct.render(expected, editor.state.document);
    await expect.poll(() => pixels(canvas)).toEqual(pixels(expected));
    editor.cancelTransaction();
  });

  it('matches direct rendering and PNG pixels for adjusted geometry, alpha, and annotations without transferring the original', async () => {
    const { image, document } = await fixture();
    const worker = createRenderWorker('worker', image);
    const direct = createCanvasRenderer('worker', image);
    cleanup.push(() => worker.dispose(), () => direct.dispose());
    const edited = updateImageGeometry(updateImageAdjustments(document, { brightness: 1.5, contrast: 0.5, saturation: 0.25, exposure: 1.25 }), {
      crop: { x: 0.25, y: 0.5, width: 3.5, height: 3 }, flipX: true, rotation: Math.PI / 2,
      outputSize: { width: 6, height: 7 },
    });
    const expected = target(6, 7); direct.render(expected, edited);
    const frame = await worker.preview(edited, 6, 7, {});
    try {
      const actual = target(6, 7); actual.getContext('2d')!.drawImage(frame, 0, 0);
      expect(pixels(actual)).toEqual(pixels(expected));
    } finally { frame.close(); }
    expect(pixels(await decode(await worker.exportPng(edited)))).toEqual(pixels(await decode(await direct.exportPng(edited))));
    expect(image.width).toBe(4);
    const invalid = { ...edited, adjustments: { brightness: 1, contrast: 1, saturation: NaN, exposure: 0 } } as ImageDocument;
    await expect(worker.preview(invalid, 6, 7, {})).rejects.toThrow(RangeError);
  });

  it.each(['brightness', 'contrast', 'saturation', 'exposure'] as const)('coalesces %s behind one in-flight preview and closes stale frames after cancel, detach, and disposal', async key => {
    const gate = gateWorker();
    const { image, document } = await fixture();
    const errors: unknown[] = [];
    const editor = createEditorController(document, image, { onError: error => errors.push(error) });
    cleanup.push(() => editor.dispose());
    const canvas = target();
    const first = updateImageAdjustments(document, { [key]: 0.5 });
    editor.updateAdjustments(first.adjustments);
    editor.setPreview(canvas);
    // Real worker startup can exceed the default poll timeout under browser load.
    await expect.poll(() => gate.frames.length, { timeout: 5000 }).toBe(1);
    for (const value of [0.6, 0.7, 0.8]) editor.updateAdjustments({ [key]: value });
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(gate.sent.filter(request => request.type === 'preview')).toHaveLength(1);
    const stale = gate.release();
    await expect.poll(() => stale.width).toBe(0);
    expect(pixels(canvas).every(channel => channel === 0)).toBe(true);
    await expect.poll(() => gate.frames.length).toBe(1);
    expect(gate.sent.filter(request => request.type === 'preview')).toHaveLength(2);
    const latest = gate.sent.filter(request => request.type === 'preview').at(-1);
    expect(latest?.type === 'preview' && latest.document.adjustments[key]).toBe(0.8);
    gate.release();
    const expected = { brightness: 75, contrast: 80, saturation: 88, exposure: 104 }[key];
    await expect.poll(() => pixels(canvas)[0]).toBe(expected);

    editor.beginTransaction(); editor.updateAdjustments({ [key]: 0.3 });
    await expect.poll(() => gate.frames.length).toBe(1);
    editor.cancelTransaction();
    const canceled = gate.release();
    await expect.poll(() => canceled.width).toBe(0);
    await expect.poll(() => gate.frames.length).toBe(1);
    gate.release();
    await expect.poll(() => pixels(canvas)[0]).toBe(expected);

    editor.updateAdjustments({ [key]: 0.4 });
    await expect.poll(() => gate.frames.length).toBe(1);
    editor.setPreview(null);
    const detached = gate.release();
    await expect.poll(() => detached.width).toBe(0);
    expect(pixels(canvas)[0]).toBe(expected);
    editor.setPreview(canvas);
    await expect.poll(() => gate.frames.length).toBe(1);
    // Keep the worker alive so its already-produced frame can really be delivered after disposal.
    // WebKit drops synthetic message events on a terminated Worker.
    const exporting = editor.exportPng();
    editor.dispose();
    const disposed = gate.release();
    await expect.poll(() => disposed.width).toBe(0);
    await exporting;
    expect(gate.terminations).toBe(1);
    expect(errors).toEqual([]);
  });

  it.each(['brightness', 'contrast', 'saturation', 'exposure'] as const)('captures %s exports through later edits and disposal, keeping its worker alive only until encoding completes', async key => {
    const gate = gateWorker();
    const { image, document } = await fixture();
    const editor = createEditorController(document, image);
    cleanup.push(() => editor.dispose());
    editor.updateAdjustments({ [key]: 0.5 });
    const exporting = editor.exportPng();
    editor.updateAdjustments({ [key]: 0.25 });
    editor.dispose();
    expect(gate.terminations).toBe(0);
    const png = await decode(await exporting);
    expect(pixels(png).slice(0, 4)).toEqual({
      brightness: [67, 101, 135, 255], contrast: [81, 121, 161, 255], saturation: [99, 119, 139, 255], exposure: [95, 141, 187, 255],
    }[key]);
    expect(gate.terminations).toBe(1);
    expect(image.width).toBe(4);
  });

  it('restores neutral pixels while a worker is busy and rejects frames for resized or replaced preview targets', async () => {
    const gate = gateWorker();
    const { image, document } = await fixture();
    const editor = createEditorController(document, image);
    cleanup.push(() => editor.dispose());
    const canvas = target();
    editor.setPreview(canvas);
    await expect.poll(() => pixels(canvas)[0]).toBe(80);
    editor.beginTransaction(); editor.updateAdjustments({ brightness: 0.5 });
    await expect.poll(() => gate.frames.length).toBe(1);
    editor.cancelTransaction();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(pixels(canvas)[0]).toBe(80);
    const canceled = gate.release();
    await expect.poll(() => canceled.width).toBe(0);
    expect(pixels(canvas)[0]).toBe(80);
    editor.updateAdjustments({ brightness: 0.7 });
    await expect.poll(() => gate.frames.length).toBe(1);
    canvas.width = 5;
    const resized = gate.release();
    await expect.poll(() => resized.width).toBe(0);
    expect(pixels(canvas).every(channel => channel === 0)).toBe(true);
    editor.setPreview(canvas);
    await expect.poll(() => gate.frames.length).toBe(1);
    const replacement = target(5, 4);
    const matrix = new DOMMatrix().translate(1, 0);
    editor.setPreview(replacement, { outputToCanvas: matrix }); matrix.e = 20;
    const replaced = gate.release();
    await expect.poll(() => replaced.width).toBe(0);
    await expect.poll(() => gate.frames.length).toBe(1);
    gate.release();
    await expect.poll(() => pixels(replacement).slice(0, 8)).toEqual([0, 0, 0, 0, 72, 109, 146, 255]);
    expect(pixels(canvas).every(channel => channel === 0)).toBe(true);
  });

  it('uses the synchronous path when workers are unsupported or fail to start', async () => {
    const { image, document } = await fixture();
    for (const replacement of [undefined, class { constructor() { throw new Error('Worker blocked.'); } }]) {
      vi.stubGlobal('Worker', replacement);
      const editor = createEditorController(document, image);
      cleanup.push(() => editor.dispose());
      editor.updateAdjustments({ brightness: 0.5 });
      const png = await decode(await editor.exportPng());
      expect(pixels(png).slice(0, 4)).toEqual([67, 101, 135, 255]);
    }
  });

  it('falls back after a worker module failure even when an export outlives the controller', async () => {
    const NativeWorker = globalThis.Worker;
    vi.stubGlobal('Worker', class extends NativeWorker {
      constructor() { super('data:text/javascript,throw new Error("Worker module failed.")', { type: 'module' }); }
    });
    const { image, document } = await fixture();
    const errors: unknown[] = [];
    const editor = createEditorController(document, image, { onError: error => errors.push(error) });
    cleanup.push(() => editor.dispose());
    editor.updateAdjustments({ brightness: 0.5 });
    const exporting = editor.exportPng();
    editor.dispose();
    expect(pixels(await decode(await exporting)).slice(0, 4)).toEqual([67, 101, 135, 255]);
    expect(image.width).toBe(4);
    expect(errors).toEqual([]);
  });

  it('closes a private bitmap clone that finishes after disposal and retains the caller original', async () => {
    const { image, document } = await fixture();
    const clone = await createImageBitmap(image);
    cleanup.push(() => clone.close());
    let finish: ((image: ImageBitmap) => void) | undefined;
    vi.spyOn(globalThis, 'createImageBitmap').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const worker = createRenderWorker('worker', image);
    cleanup.push(() => worker.dispose());
    const request = worker.preview(updateImageAdjustments(document, { brightness: 0.5 }), 4, 4, {});
    const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    worker.dispose();
    finish!(clone);
    await rejected;
    expect(clone.width).toBe(0);
    expect(image.width).toBe(4);
  });
});
