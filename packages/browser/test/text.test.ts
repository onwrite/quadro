import { afterEach, describe, expect, it } from 'vitest';
import {
  createImageDocument, identityMatrix, multiplyMatrices, planImageTransform, rotationMatrix,
  scaleMatrix, transformPoint, translationMatrix, updateImageGeometry,
} from '@onwrite/quadro-core';
import type { TextAnnotation } from '@onwrite/quadro-core';
import { createCanvasRenderer, createEditorController, hitTestAnnotation, measureAnnotationText } from '../src/index.js';
import type { CanvasTarget } from '../src/index.js';
import { createRenderWorker } from '../src/render-worker.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
});

function canvas(width = 160, height = 100): HTMLCanvasElement {
  return Object.assign(document.createElement('canvas'), { width, height });
}

function pixels(target: CanvasTarget): number[][] {
  const context = 'convertToBlob' in target ? target.getContext('2d')! : target.getContext('2d')!;
  const data = context.getImageData(0, 0, target.width, target.height).data;
  return Array.from({ length: data.length / 4 }, (_, index) => Array.from(data.slice(index * 4, index * 4 + 4)));
}

function text(): TextAnnotation {
  return {
    type: 'text',
    id: 'text',
    text: 'Hello',
    position: { x: 12, y: 15 },
    fontSize: 32,
    transform: identityMatrix(),
    fill: { r: 0, g: 0, b: 255, a: 1 },
    opacity: 1,
  };
}

async function fixture() {
  const original = await createImageBitmap(canvas());
  const renderer = createCanvasRenderer('original', original);
  const source = { id: 'original', width: 160, height: 100 };
  cleanup.push(() => original.close(), () => renderer.dispose());
  return { original, renderer, source };
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(blob);
  try {
    const target = canvas(image.width, image.height);
    target.getContext('2d')!.drawImage(image, 0, 0);
    return target;
  } finally {
    image.close();
  }
}

describe('text annotations', () => {
  it('measures fractional font sizes used when fitting text to an image', () => {
    expect(measureAnnotationText('Your text', 33.6).width).toBeGreaterThan(0);
    expect(() => measureAnnotationText('Your text', 1e308)).toThrow(RangeError);
  });

  it('composites glyphs in painter order without changing the source and exports the same pixels', async () => {
    const { renderer, source, original } = await fixture();
    const document = createImageDocument(source, {}, [
      { type: 'rectangle', id: 'back', transform: identityMatrix(), opacity: 1,
        rect: { x: 0, y: 0, width: 160, height: 100 }, stroke: null, fill: { r: 255, g: 0, b: 0, a: 1 } },
      text(),
      { type: 'rectangle', id: 'front', transform: identityMatrix(), opacity: 1,
        rect: { x: 0, y: 30, width: 160, height: 4 }, stroke: null, fill: { r: 0, g: 255, b: 0, a: 1 } },
    ]);
    const saved = JSON.stringify(document);
    const target = canvas();
    renderer.render(target, document);
    const frame = pixels(target);
    expect(frame.filter(pixel => pixel[2] === 255 && pixel[0] === 0).length).toBeGreaterThan(100);
    expect(frame.slice(30 * 160, 34 * 160).every(pixel => pixel.join() === '0,255,0,255')).toBe(true);
    expect(frame[0]).toEqual([255, 0, 0, 255]);
    expect(pixels(await decode(await renderer.exportPng(document)))).toEqual(frame);
    const untouched = canvas();
    untouched.getContext('2d')!.drawImage(original, 0, 0);
    expect(pixels(untouched).every(pixel => pixel[3] === 0)).toBe(true);
    expect(JSON.stringify(document)).toBe(saved);
  });

  it('preserves text alpha and clips transformed glyphs to a rotated crop', async () => {
    const { renderer, source } = await fixture();
    const initial = createImageDocument(source, {}, [{ ...text(), text: 'HHHHHHHH', position: { x: 0, y: 12 },
      fontSize: 48, opacity: 0.5, fill: { r: 0, g: 0, b: 255, a: 0.5 } }]);
    const document = updateImageGeometry(initial, { crop: { x: 20, y: 10, width: 100, height: 70 },
      rotation: Math.PI / 4, flipX: true });
    const plan = planImageTransform(document);
    const target = canvas(plan.outputSize.width, plan.outputSize.height);
    renderer.render(target, document);
    const frame = pixels(target);
    expect(frame.filter(pixel => pixel[3]! > 0).length).toBeGreaterThan(200);
    expect(Math.max(...frame.map(pixel => pixel[3]!))).toBe(64);
    for (const [index, pixel] of frame.entries()) {
      const pixelCenter = { x: index % target.width + 0.5, y: Math.floor(index / target.width) + 0.5 };
      const point = transformPoint(pixelCenter, plan.outputToSource);
      const crop = plan.sourceRect;
      // Allow one pixel at the antialiased crop boundary.
      const outsideCrop = point.x < crop.x - 1 || point.x > crop.x + crop.width + 1 ||
        point.y < crop.y - 1 || point.y > crop.y + crop.height + 1;
      if (outsideCrop) expect(pixel[3]).toBe(0);
    }
    const output = pixels(await decode(await renderer.exportPng(document)));
    expect(output).toEqual(frame);
    const empty = createImageDocument(source, {}, [{ ...text(), text: '' }, { ...text(), id: 'spaces', text: '   ' }]);
    renderer.render(target, empty);
    expect(pixels(target).every(pixel => pixel[3] === 0)).toBe(true);
  });

  it('picks the transformed line box including inter-glyph space and ignores invisible or cropped text', () => {
    const localTransform = multiplyMatrices(rotationMatrix(0.2), scaleMatrix(1.3, 0.7));
    const node = {
      ...text(),
      text: 'I I',
      position: { x: 0, y: 0 },
      transform: multiplyMatrices(translationMatrix(50, 25), localTransform),
    };
    const bounds = measureAnnotationText(node.text, node.fontSize);
    const outputToCanvas = { a: 2, b: 0.2, c: -0.1, d: 1.5, e: 10, f: 20 };
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    const localToCanvas = multiplyMatrices(outputToCanvas, node.transform);
    const point = transformPoint(center, localToCanvas);
    const source = { id: 'original', width: 160, height: 100 };
    const document = createImageDocument(source, {}, [node, { ...node, id: 'transparent', opacity: 0 },
      { ...node, id: 'empty', text: '   ' }, { ...node, id: 'clear', fill: { ...node.fill, a: 0 } }]);
    expect(hitTestAnnotation(document, point, { outputToCanvas })).toBe('text');
    expect(hitTestAnnotation(document, { x: 0, y: 0 }, { outputToCanvas })).toBe(null);
    const cropped = updateImageGeometry(document, { crop: { x: 0, y: 0, width: 5, height: 5 } });
    expect(hitTestAnnotation(cropped, point, { outputToCanvas, tolerance: 10000 })).toBe(null);
  });

  it('moves text through the controller as one undo step and restores edits and deletion', async () => {
    const { original, source } = await fixture();
    const document = createImageDocument(source, {}, [text()]);
    const editor = createEditorController(document, original);
    cleanup.push(() => editor.dispose());
    const viewport = multiplyMatrices(translationMatrix(8, 12), scaleMatrix(2));
    const point = transformPoint({ x: 30, y: 30 }, viewport);
    editor.beginAnnotationDrag(point, { outputToCanvas: viewport });
    expect(editor.state.selectedAnnotationId).toBe('text');
    editor.updateAnnotationDrag({ x: point.x + 10, y: point.y + 4 });
    editor.updateAnnotationDrag({ x: point.x + 20, y: point.y + 12 });
    editor.commitTransaction();
    const moved = editor.state.document;
    expect(moved.annotations[0]!.transform).toEqual(translationMatrix(10, 6));
    editor.undo();
    expect(editor.state.document).toEqual(document);
    editor.redo();
    expect(editor.state.document).toBe(moved);
    editor.updateAnnotation({ ...text(), text: 'Edited', fontSize: 40 });
    editor.removeAnnotation('text');
    expect(editor.state.selectedAnnotationId).toBe(null);
    editor.undo();
    expect(editor.state.document.annotations[0]).toMatchObject({ text: 'Edited', fontSize: 40 });
    editor.undo();
    expect(editor.state.document).toBe(moved);
  });

  it('keeps worker text layout, viewport scaling, and PNG output consistent with the main renderer', async () => {
    const { renderer, source, original } = await fixture();
    const worker = createRenderWorker(source.id, original);
    cleanup.push(() => worker.dispose());
    const document = updateImageGeometry(createImageDocument(source, {}, [text()]), { rotation: Math.PI / 2, flipY: true });
    const options = { outputToCanvas: multiplyMatrices(translationMatrix(4, 6), scaleMatrix(1.5)) };
    const expected = canvas(180, 260);
    renderer.render(expected, document, options);
    const frame = await worker.preview(document, expected.width, expected.height, options);
    try {
      const actual = canvas(expected.width, expected.height);
      actual.getContext('2d')!.drawImage(frame, 0, 0);
      expect(pixels(actual)).toEqual(pixels(expected));
    } finally {
      frame.close();
    }
    const workerPng = await decode(await worker.exportPng(document));
    const mainPng = await decode(await renderer.exportPng(document));
    expect(pixels(workerPng)).toEqual(pixels(mainPng));
  });

  it('rejects text arithmetic overflow before clearing the destination', async () => {
    const { renderer, source } = await fixture();
    const target = canvas();
    const context = target.getContext('2d')!;
    context.fillStyle = 'red';
    context.fillRect(0, 0, target.width, target.height);
    for (const node of [{ ...text(), fontSize: 1e308 }, { ...text(), transform: scaleMatrix(1e308) }]) {
      expect(() => renderer.render(target, createImageDocument(source, {}, [node]))).toThrow(RangeError);
      expect(pixels(target).every(pixel => pixel.join() === '255,0,0,255')).toBe(true);
    }
  });
});
