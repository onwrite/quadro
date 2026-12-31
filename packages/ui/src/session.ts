import type { AffineMatrix } from '@onwrite/quadro-core';
import { bindAnnotationPointerEvents } from '@onwrite/quadro-browser';
import type { AnnotationPointerBinding, CanvasRenderer, EditorController } from '@onwrite/quadro-browser';
import { bindAnnotationControls } from './annotation-controls.js';
import type { EditorContext } from './context.js';
import { bindShapeDrawing } from './drawing.js';
import { findElement } from './elements.js';
import { bindAnnotationHandles } from './handles.js';
import { bindInlineText } from './inline-text.js';

/** One open image, with the renderers and annotation bindings that last as long as it does. */
export interface Session {
  editor: EditorController;
  bitmap: ImageBitmap;
  name: string;
  compareRenderer: CanvasRenderer | null;
  overflowRenderer: CanvasRenderer | null;
  pointers: AnnotationPointerBinding | null;
  handles: ReturnType<typeof bindAnnotationHandles> | null;
  drawing: ReturnType<typeof bindShapeDrawing> | null;
  annotationControls: ReturnType<typeof bindAnnotationControls> | null;
  inlineText: ReturnType<typeof bindInlineText> | null;
  unsubscribe: () => void;
  exports: number;
  retired: boolean;
}

export function createSession(editor: EditorController, bitmap: ImageBitmap, name: string): Session {
  return {
    editor, bitmap, name, compareRenderer: null, overflowRenderer: null, pointers: null, handles: null, drawing: null,
    annotationControls: null, inlineText: null, unsubscribe: () => {}, exports: 0, retired: false,
  };
}

/** Connects an open image to the editor's controls and its annotation gestures. */
export function bindSession(context: EditorContext, session: Session, getViewport: () => AffineMatrix): void {
  const { root, elements: { canvas, selection }, t, status, report, sync } = context;
  const { editor } = session;
  session.pointers = bindAnnotationPointerEvents(canvas, editor, {
    getOutputToCanvas: getViewport,
    tolerance: 6,
    onError: report,
  });
  session.unsubscribe = editor.subscribe(sync);
  session.handles = bindAnnotationHandles(selection, editor, getViewport, report);
  const drawing = bindShapeDrawing(selection, editor, getViewport, report, tool => {
    sync();
    session.annotationControls?.sync();
    status(tool ? tool === 'path' ? t.markerHint : tool === 'line' ? t.drawLine : t.drawRectangle : t.drawingOff);
  });
  session.drawing = drawing;
  session.annotationControls = bindAnnotationControls(
    findElement(root, '[data-panel="annotate"]'),
    editor,
    report,
    (tool, change) => drawing.setStyle(tool, change),
    () => drawing.tool ? { tool: drawing.tool, style: drawing.getStyle(drawing.tool) } : null,
    t,
  );
  session.inlineText = bindInlineText(findElement(root, '[data-inline-text-layer]'), canvas, editor, getViewport,
    session.annotationControls, report);
}

/** Releases what an image holds. Its bitmap stays open while an export is still encoding it. */
export function closeSession(session: Session): void {
  session.compareRenderer?.dispose();
  session.overflowRenderer?.dispose();
  session.inlineText?.dispose();
  session.annotationControls?.dispose();
  session.unsubscribe();
  session.handles?.dispose();
  session.drawing?.dispose();
  session.pointers?.dispose();
  session.editor.dispose();
  session.retired = true;
  // Encoding may still be using this source after the user opens another file.
  if (session.exports === 0) session.bitmap.close();
}
