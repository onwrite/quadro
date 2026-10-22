import type { ImageDocument } from '@onwrite/quadro-core';
import type { CanvasRenderOptions } from './renderer.js';
import type { RenderWorkerRequest, RenderWorkerResponse } from './render-worker-protocol.js';

/** Distinguishes unavailable background processing from a failed document/render operation. */
export class WorkerUnavailableError extends Error {}

/** One lazily initialized worker, with a private bitmap clone and bounded preview ownership. */
export function createRenderWorker(sourceId: string, original: ImageBitmap) {
  const worker = new Worker(new URL('./render.worker.js', import.meta.url), { type: 'module' });
  let ready: Promise<void> | null = null;
  let stopped: Error | null = null;
  let disposed = false;
  let exports = 0;
  let nextId = 0;
  type Result = ImageBitmap | Blob | void;
  const pending = new Map<number, { preview: boolean; resolve: (value: Result) => void; reject: (error: Error) => void }>();
  const aborted = (): DOMException => new DOMException('Background rendering was canceled.', 'AbortError');

  function stop(error: Error): void {
    if (stopped) return;
    stopped = error;
    worker.terminate();
    for (const job of pending.values()) job.reject(error);
    pending.clear();
  }

  worker.addEventListener('error', event => {
    event.preventDefault();
    stop(new WorkerUnavailableError(event.message || 'Render worker failed to load.'));
  });
  worker.addEventListener('messageerror', () => stop(new WorkerUnavailableError('Render worker messages could not be decoded.')));
  worker.addEventListener('message', (event: MessageEvent<RenderWorkerResponse>) => {
    const response = event.data;
    const job = pending.get(response.id);
    if (!job) {
      if (response.type === 'preview') response.image.close();
      return;
    }
    pending.delete(response.id);
    if (response.type === 'error') {
      const error = response.domException ? new DOMException(response.message, response.name)
        : response.name === 'RangeError' ? new RangeError(response.message)
        : response.name === 'TypeError' ? new TypeError(response.message) : new Error(response.message);
      if (!(error instanceof DOMException)) error.name = response.name;
      if (response.id === 0) {
        const unavailable = new WorkerUnavailableError(response.message);
        job.reject(unavailable);
        stop(unavailable);
      } else job.reject(error);
    } else job.resolve(response.type === 'preview' ? response.image : response.type === 'export' ? response.blob : undefined);
  });

  function send<T extends Result>(request: RenderWorkerRequest, transfer: Transferable[] = []): Promise<T> {
    if (stopped) return Promise.reject(stopped);
    return new Promise<T>((resolve, reject) => {
      pending.set(request.id, { preview: request.type === 'preview', resolve: value => resolve(value as T), reject });
      try { worker.postMessage(request, transfer); }
      catch (error) {
        pending.delete(request.id);
        reject(error);
      }
    });
  }

  function initialize(): Promise<void> {
    ready ??= (async () => {
      const image = await createImageBitmap(original);
      if (stopped) { image.close(); throw stopped; }
      try { await send<void>({ type: 'init', id: 0, sourceId, image }, [image]); }
      catch (error) { image.close(); throw error; }
    })().catch(error => {
      if (stopped) throw stopped;
      const unavailable = new WorkerUnavailableError(error instanceof Error ? error.message : 'Render worker could not initialize.');
      stop(unavailable);
      throw unavailable;
    });
    return ready;
  }

  return {
    async preview(document: ImageDocument, width: number, height: number, options: CanvasRenderOptions, interactive = false): Promise<ImageBitmap> {
      if (disposed) throw aborted();
      await initialize();
      if (disposed) throw aborted();
      return send<ImageBitmap>({ type: 'preview', id: ++nextId, document, width, height, options, interactive });
    },
    async exportPng(document: ImageDocument): Promise<Blob> {
      if (disposed) throw aborted();
      exports++;
      try {
        await initialize();
        return await send<Blob>({ type: 'export', id: ++nextId, document });
      } finally {
        exports--;
        if (disposed && exports === 0) stop(aborted());
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const [id, job] of pending) {
        if (job.preview) { pending.delete(id); job.reject(aborted()); }
      }
      if (exports === 0) stop(aborted());
    },
  };
}
