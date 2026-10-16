import { createCanvasRenderer, createInteractiveRenderer } from './renderer.js';
import type { CanvasRenderer } from './renderer.js';
import type { RenderWorkerRequest, RenderWorkerResponse } from './render-worker-protocol.js';

// Only this entry point runs in a dedicated worker; the package remains safe to import elsewhere.
const scope = globalThis as unknown as Pick<Worker, 'addEventListener' | 'postMessage'>;
let renderer: CanvasRenderer | null = null;
let interactiveRenderer: CanvasRenderer | null = null;
let preview: OffscreenCanvas | null = null;

function reply(message: RenderWorkerResponse, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

scope.addEventListener('message', async (event: MessageEvent<RenderWorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'init') {
      const probe = new OffscreenCanvas(1, 1);
      if (!probe.getContext('2d') || typeof probe.transferToImageBitmap !== 'function') {
        throw new Error('Worker Canvas 2D is unavailable.');
      }
      probe.width = 0;
      renderer = createCanvasRenderer(request.sourceId, request.image);
      interactiveRenderer = createInteractiveRenderer(request.sourceId, request.image);
      reply({ type: 'ready', id: request.id });
    } else if (renderer === null) {
      throw new Error('Render worker has not been initialized.');
    } else if (request.type === 'preview') {
      if (preview === null) preview = new OffscreenCanvas(request.width, request.height);
      if (preview.width !== request.width) preview.width = request.width;
      if (preview.height !== request.height) preview.height = request.height;
      (request.interactive ? interactiveRenderer! : renderer).render(preview, request.document, request.options);
      const image = preview.transferToImageBitmap();
      try { reply({ type: 'preview', id: request.id, image }, [image]); }
      catch (error) { image.close(); throw error; }
    } else {
      const blob = await renderer.exportPng(request.document);
      reply({ type: 'export', id: request.id, blob });
    }
  } catch (error) {
    const failure = error instanceof Error || error instanceof DOMException ? error : new Error('Image processing failed.');
    reply({ type: 'error', id: request.id, name: failure.name, message: failure.message,
      domException: failure instanceof DOMException });
  }
});
