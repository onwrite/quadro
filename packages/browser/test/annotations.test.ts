import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createImageDocument, identityMatrix, multiplyMatrices, rotationMatrix, scaleMatrix,
  translationMatrix, updateImageGeometry,
} from '@onwrite/quadro-core';
import type { Annotation, AnnotationColor, LineAnnotation, PathAnnotation, RectangleAnnotation, Rect } from '@onwrite/quadro-core';
import { createCanvasRenderer, hitTestAnnotation } from '../src/index.js';
import type { CanvasTarget } from '../src/index.js';

const red: AnnotationColor = { r: 255, g: 0, b: 0, a: 1 };
const green: AnnotationColor = { r: 0, g: 255, b: 0, a: 1 };
const blue: AnnotationColor = { r: 0, g: 0, b: 255, a: 1 };
const clear = [0, 0, 0, 0];
const cleanup: (() => void)[] = [];

afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.unstubAllGlobals();
});

function canvas(width: number, height: number): HTMLCanvasElement {
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  return target;
}

function pixels(target: CanvasTarget): number[][] {
  const context = 'convertToBlob' in target ? target.getContext('2d') : target.getContext('2d');
  if (context === null) throw new Error('Test requires Canvas 2D.');
  const data = context.getImageData(0, 0, target.width, target.height).data;
  return Array.from({ length: data.length / 4 }, (_, index) => Array.from(data.slice(index * 4, index * 4 + 4)));
}

async function fixture(width = 8, height = 8, background = clear) {
  const source = canvas(width, height);
  const data = new Uint8ClampedArray(Array.from({ length: width * height }, () => background).flat());
  source.getContext('2d')!.putImageData(new ImageData(data, width, height), 0, 0);
  const bitmap = await createImageBitmap(source);
  const renderer = createCanvasRenderer('original', bitmap);
  cleanup.push(() => bitmap.close(), () => renderer.dispose());
  return { renderer, source: { id: 'original', width, height }, bitmap };
}

function rectangle(id: string, rect: Rect, fill: AnnotationColor): RectangleAnnotation {
  return { type: 'rectangle', id, rect, fill, stroke: null, opacity: 1, transform: identityMatrix() };
}

async function decode(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const target = canvas(bitmap.width, bitmap.height);
    target.getContext('2d')!.drawImage(bitmap, 0, 0);
    return target;
  } finally {
    bitmap.close();
  }
}

describe('annotation pixels', () => {
  it('agrees with hit-testing at opaque pixel centers after affine transforms and crop clipping', async () => {
    const { renderer, source } = await fixture();
    const initial = createImageDocument(source, {}, [
      rectangle('red', { x: 0, y: 0, width: 8, height: 8 }, red),
      { ...rectangle('blue', { x: 1, y: 1, width: 6, height: 6 }, blue), fill: null, stroke: { color: blue, width: 1.5 } },
      {
        type: 'line', id: 'green', start: { x: 0, y: 0 }, end: { x: 8, y: 8 },
        transform: identityMatrix(), opacity: 1, stroke: { color: green, width: 1.5 },
      },
    ]);
    const scene = updateImageGeometry(initial, {
      crop: { x: 1, y: 1, width: 6, height: 6 }, rotation: 0.35, flipX: true,
    });
    const outputToCanvas = { a: 2, b: 0.25, c: 0.5, d: 2, e: 2.2, f: 1.1 };
    const target = canvas(24, 24);
    renderer.render(target, scene, { outputToCanvas });
    const colors = new Map([['255,0,0,255', 'red'], ['0,255,0,255', 'green'], ['0,0,255,255', 'blue']]);
    const seen = new Set<string>();
    for (const [index, pixel] of pixels(target).entries()) {
      const expected = colors.get(pixel.join(','));
      if (expected === undefined) continue;
      const hit = hitTestAnnotation(scene, { x: index % target.width + 0.5, y: Math.floor(index / target.width) + 0.5 }, { outputToCanvas });
      expect(hit).toBe(expected);
      seen.add(expected);
    }
    expect(seen).toEqual(new Set(['red', 'green', 'blue']));
  });

  it('paints fills and strokes in document order, multiplying opacity and paint alpha without leaking state', async () => {
    const { renderer, source, bitmap } = await fixture();
    const annotations: Annotation[] = [
      { ...rectangle('box', { x: 2, y: 2, width: 4, height: 4 }, red), stroke: { color: blue, width: 2 } },
      { ...rectangle('translucent', { x: 0, y: 0, width: 1, height: 1 }, { ...red, a: 0.5 }), opacity: 0.5 },
      rectangle('top', { x: 3, y: 3, width: 1, height: 1 }, green),
    ];
    const document = createImageDocument(source, {}, annotations);
    const saved = JSON.stringify(document);
    const target = canvas(8, 8);
    renderer.render(target, document);
    const frame = pixels(target);
    expect(frame[3 * 8 + 1]).toEqual([0, 0, 255, 255]);
    expect(frame[4 * 8 + 4]).toEqual([255, 0, 0, 255]);
    expect(frame[3 * 8 + 3]).toEqual([0, 255, 0, 255]);
    expect(frame[0]).toEqual([255, 0, 0, 64]);
    expect(frame[7 * 8 + 7]).toEqual(clear);
    expect(pixels(await decode(await renderer.exportPng(document)))).toEqual(frame);
    const original = canvas(8, 8);
    original.getContext('2d')!.drawImage(bitmap, 0, 0);
    expect(pixels(original).every((pixel) => pixel[3] === 0)).toBe(true);
    expect(JSON.stringify(document)).toBe(saved);
  });

  it('draws local line geometry and stroke width through the node and viewport transforms', async () => {
    const { renderer, source } = await fixture();
    const line: LineAnnotation = {
      type: 'line', id: 'line', start: { x: 0, y: 0 }, end: { x: 4, y: 0 },
      transform: multiplyMatrices(translationMatrix(6, 2), rotationMatrix(Math.PI / 2)),
      opacity: 1, stroke: { color: red, width: 2 },
    };
    const target = new OffscreenCanvas(20, 20);
    renderer.render(target, createImageDocument(source, {}, [line]), {
      outputToCanvas: multiplyMatrices(translationMatrix(1, 1), scaleMatrix(2)),
    });
    const frame = pixels(target);
    expect(frame[8 * 20 + 12]).toEqual([255, 0, 0, 255]);
    expect(frame[8 * 20 + 10]).toEqual(clear);
    expect(frame[4 * 20 + 12]).toEqual(clear);
    expect(frame[13 * 20 + 12]).toEqual(clear);
  });

  it('uses remapped output coordinates once for crop/flip/rotation/resize and PNG export', async () => {
    const { renderer, source } = await fixture();
    const initial = createImageDocument(source, {}, [
      rectangle('box', { x: 2, y: 2, width: 2, height: 2 }, red),
    ]);
    const edited = updateImageGeometry(initial, {
      crop: { x: 2, y: 2, width: 4, height: 4 }, flipX: true, rotation: Math.PI / 2,
      outputSize: { width: 8, height: 8 },
    });
    const target = canvas(18, 18);
    renderer.render(target, edited, {
      outputToCanvas: multiplyMatrices(translationMatrix(1, 1), scaleMatrix(2)),
    });
    expect(pixels(target)[13 * 18 + 13]).toEqual([255, 0, 0, 255]);
    expect(pixels(target)[13 * 18 + 8]).toEqual(clear);
    const exported = await decode(await renderer.exportPng(edited));
    expect(pixels(exported)).toEqual(Array.from({ length: 64 }, (_, index) =>
      index % 8 >= 4 && Math.floor(index / 8) >= 4 ? [255, 0, 0, 255] : clear,
    ));
  });

  it('clips retained annotations to the rotated crop footprint, including transparent output corners', async () => {
    const { renderer, source } = await fixture();
    const initial = createImageDocument(source, {}, [
      rectangle('cover', { x: -2, y: -2, width: 12, height: 12 }, red),
    ]);
    const edited = updateImageGeometry(initial, {
      crop: { x: 2, y: 2, width: 4, height: 4 }, rotation: Math.PI / 4,
    });
    const target = canvas(6, 6);
    renderer.render(target, edited);
    const frame = pixels(target);
    expect(frame[0]).toEqual(clear);
    expect(frame[5]).toEqual(clear);
    expect(frame[30]).toEqual(clear);
    expect(frame[35]).toEqual(clear);
    expect(frame[2 * 6 + 2]).toEqual([255, 0, 0, 255]);
    expect(pixels(await decode(await renderer.exportPng(edited)))).toEqual(frame);
    expect(edited.annotations).toHaveLength(1);
  });

  it('preserves fractional crop coverage in HTML/Offscreen previews and PNG without changing image coverage', async () => {
    const { renderer, source } = await fixture(3, 2);
    const edited = updateImageGeometry(createImageDocument(source, {}, [
      rectangle('cover', { x: 0, y: 0, width: 3, height: 2 }, red),
    ]), { crop: { x: 1.25, y: 0.5, width: 0.5, height: 1 } });
    const frames: number[][] = [];
    for (const viewport of [identityMatrix(), translationMatrix(0.25, 0)]) {
      for (const target of [canvas(1, 1), new OffscreenCanvas(1, 1)]) {
        renderer.render(target, edited, { outputToCanvas: viewport });
        frames.push(pixels(target)[0]!);
      }
    }
    frames.push(pixels(await decode(await renderer.exportPng(edited)))[0]!);
    expect(frames).toEqual(Array.from({ length: 5 }, () => [255, 0, 0, 128]));
  });

  it('retains a stroked rectangle hole when the crop is entirely inside it and fills wide outlines', async () => {
    const { renderer, source } = await fixture();
    const outline: RectangleAnnotation = {
      ...rectangle('outline', { x: 1, y: 1, width: 6, height: 6 }, red),
      fill: null, stroke: { color: blue, width: 2 },
    };
    const document = createImageDocument(source, {}, [outline]);
    const cropped = updateImageGeometry(document, { crop: { x: 3, y: 3, width: 2, height: 2 } });
    expect(pixels(await decode(await renderer.exportPng(cropped)))).toEqual(Array.from({ length: 4 }, () => clear));
    const wide = createImageDocument(source, {}, [{
      ...outline, rect: { x: 3, y: 2, width: 2, height: 4 }, stroke: { color: blue, width: 4 },
    }]);
    const target = canvas(8, 8);
    renderer.render(target, wide);
    expect(pixels(target)[4 * 8 + 4]).toEqual([0, 0, 255, 255]);
    expect(pixels(target)[4 * 8]).toEqual(clear);
  });

  it('renders curved and single-dot freehand paths identically in preview and PNG export with crop clipping', async () => {
    const { renderer, source } = await fixture(16, 16);
    const stroke: PathAnnotation = {
      type: 'path', id: 'stroke',
      points: [{ x: 2, y: 4 }, { x: 8, y: 4 }, { x: 12, y: 10 }],
      transform: identityMatrix(), opacity: 1,
      stroke: { color: red, width: 3 },
    };
    const dot: PathAnnotation = {
      type: 'path', id: 'dot',
      points: [{ x: 4, y: 12 }],
      transform: identityMatrix(), opacity: 1,
      stroke: { color: blue, width: 4 },
    };
    const doc = createImageDocument(source, {}, [stroke, dot]);
    const target = canvas(16, 16);
    renderer.render(target, doc);
    const frame = pixels(target);
    expect(frame[4 * 16 + 4]).toEqual([255, 0, 0, 255]);
    expect(frame[12 * 16 + 4]).toEqual([0, 0, 255, 255]);
    expect(frame[14 * 16 + 14]).toEqual(clear);
    expect(pixels(await decode(await renderer.exportPng(doc)))).toEqual(frame);

    const cropped = updateImageGeometry(doc, { crop: { x: 0, y: 0, width: 8, height: 8 } });
    const croppedTarget = canvas(8, 8);
    renderer.render(croppedTarget, cropped);
    expect(pixels(croppedTarget)[4 * 8 + 4]).toEqual([255, 0, 0, 255]);
    expect(pixels(await decode(await renderer.exportPng(cropped)))).toEqual(pixels(croppedTarget));

    // A multi-point translucent path must be stroked once, not accumulated per segment.
    const translucent: PathAnnotation = {
      type: 'path', id: 'translucent',
      points: [{ x: 2, y: 8 }, { x: 6, y: 8 }, { x: 10, y: 8 }, { x: 14, y: 8 }],
      transform: identityMatrix(), opacity: 1,
      stroke: { color: { ...red, a: 0.5 }, width: 4 },
    };
    const alphaTarget = canvas(16, 16);
    renderer.render(alphaTarget, createImageDocument(source, {}, [translucent]));
    const centerAlpha = pixels(alphaTarget)[8 * 16 + 8]![3]!;
    expect(centerAlpha).toBeGreaterThanOrEqual(120);
    expect(centerAlpha).toBeLessThanOrEqual(136);
  });

  it('validates restored nodes and composed vertex overflow before clearing a valid frame', async () => {
    const { renderer, source } = await fixture();
    const target = canvas(8, 8);
    const valid = createImageDocument(source, {}, [rectangle('box', { x: 1, y: 1, width: 2, height: 2 }, red)]);
    renderer.render(target, valid);
    const frame = pixels(target);
    expect(() => renderer.render(target, {
      ...valid, annotations: [{ ...valid.annotations[0]!, transform: scaleMatrix(0) }],
    })).toThrow(RangeError);
    const enormous = createImageDocument(source, {}, [{
      ...rectangle('enormous', { x: 0, y: 0, width: 10, height: 1 }, red),
      transform: { a: 1e307, b: 0, c: 0, d: 1e-307, e: 0, f: 0 },
    }]);
    expect(() => renderer.render(target, enormous, { outputToCanvas: scaleMatrix(2) })).toThrow(RangeError);
    expect(pixels(target)).toEqual(frame);
  });

  it('encodes annotations through the HTML canvas fallback and still accepts legacy image-only documents', async () => {
    const { renderer, source } = await fixture();
    vi.stubGlobal('OffscreenCanvas', undefined);
    const document = createImageDocument(source, {}, [rectangle('box', { x: 1, y: 1, width: 2, height: 2 }, red)]);
    const exported = await decode(await renderer.exportPng(document));
    expect(pixels(exported)[1 * 8 + 1]).toEqual([255, 0, 0, 255]);
    const legacy = JSON.parse(JSON.stringify(document)) as typeof document;
    Reflect.deleteProperty(legacy, 'annotations');
    renderer.render(exported, legacy);
    expect(pixels(exported).every((pixel) => pixel[3] === 0)).toBe(true);
  });
});
