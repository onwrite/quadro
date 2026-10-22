import type { ImageDocument } from '@onwrite/quadro-core';
import type { CanvasRenderOptions } from './renderer.js';

export type RenderWorkerRequest =
  | { type: 'init'; id: number; sourceId: string; image: ImageBitmap }
  | { type: 'preview'; id: number; document: ImageDocument; width: number; height: number; options: CanvasRenderOptions; interactive: boolean }
  | { type: 'export'; id: number; document: ImageDocument };

export type RenderWorkerResponse =
  | { type: 'ready'; id: number }
  | { type: 'preview'; id: number; image: ImageBitmap }
  | { type: 'export'; id: number; blob: Blob }
  | { type: 'error'; id: number; name: string; message: string; domException: boolean };
