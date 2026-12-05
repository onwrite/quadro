import { describe, expect, it } from 'vitest';
import {
  createImageDocument, identityMatrix, multiplyMatrices, planImageTransform,
  rotationMatrix, scaleMatrix, transformPoint, translationMatrix, updateImageGeometry,
} from '@onwrite/quadro-core';
import type { Annotation, AffineMatrix, ImageDocument, LineAnnotation, PathAnnotation, RectangleAnnotation } from '@onwrite/quadro-core';
import { hitTestAnnotation } from '../src/index.js';

const source = { id: 'original', width: 100, height: 100 };
const color = { r: 255, g: 0, b: 0, a: 1 };

function rectangle(id = 'box'): RectangleAnnotation {
  return {
    type: 'rectangle', id, rect: { x: 10, y: 10, width: 20, height: 20 },
    fill: color, stroke: null, opacity: 1, transform: identityMatrix(),
  };
}

function document(...annotations: readonly Annotation[]): ImageDocument {
  return createImageDocument(source, {}, annotations);
}

describe('annotation hit-testing', () => {
  it('returns the topmost painted id, including boundaries, without changing the scene', () => {
    const scene = document(rectangle('bottom'), { ...rectangle('top'), opacity: 0.2 });
    const saved = JSON.stringify(scene);
    expect(hitTestAnnotation(scene, { x: 20, y: 20 })).toBe('top');
    expect(hitTestAnnotation(scene, { x: 10, y: 10 })).toBe('top');
    expect(hitTestAnnotation(scene, { x: 30, y: 30 })).toBe('top');
    expect(hitTestAnnotation(scene, { x: 30.01, y: 20 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 30.6, y: 30.6 }, { tolerance: 0.8 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 30.6, y: 30.6 }, { tolerance: 0.9 })).toBe('top');
    expect(hitTestAnnotation(document(), { x: 20, y: 20 })).toBeNull();
    expect(JSON.stringify(scene)).toBe(saved);
  });

  it('ignores zero-opacity nodes and zero-alpha paints while retaining visible strokes', () => {
    const outline = {
      ...rectangle('outline'), fill: { ...color, a: 0 }, stroke: { color, width: 2 },
    };
    const scene = document(rectangle('bottom'), outline, { ...rectangle('hidden'), opacity: 0 });
    expect(hitTestAnnotation(scene, { x: 20, y: 20 })).toBe('bottom');
    expect(hitTestAnnotation(scene, { x: 10, y: 20 })).toBe('outline');
    const invisible = document({ ...rectangle(), fill: { ...color, a: 0 }, stroke: { color: { ...color, a: 0 }, width: 2 } });
    expect(hitTestAnnotation(invisible, { x: 10, y: 20 }, { tolerance: 100 })).toBeNull();
  });

  it('picks miter outlines without picking holes, including wide strokes and an isolated cropped strip', () => {
    const outline = { ...rectangle(), fill: null, stroke: { color, width: 2 } };
    const scene = document(outline);
    expect(hitTestAnnotation(scene, { x: 9, y: 9 })).toBe('box');
    expect(hitTestAnnotation(scene, { x: 20, y: 20 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 12, y: 20 }, { tolerance: 1 })).toBe('box');
    expect(hitTestAnnotation(scene, { x: 12.01, y: 20 }, { tolerance: 1 })).toBeNull();
    expect(hitTestAnnotation(document({ ...outline, stroke: { color, width: 24 } }), { x: 20, y: 20 })).toBe('box');
    const cropped = updateImageGeometry(scene, { crop: { x: 15, y: 28, width: 10, height: 4 } });
    expect(hitTestAnnotation(cropped, { x: 5, y: 2 })).toBe('box');
    expect(hitTestAnnotation(cropped, { x: 5, y: 0 })).toBeNull();
    const largeOrigin = document({
      ...outline, rect: { x: 10, y: 1e16, width: 20, height: 20 },
      transform: translationMatrix(0, -1e16), stroke: { color, width: 3 },
    });
    expect(hitTestAnnotation(largeOrigin, { x: 20, y: 1 })).toBe('box');
  });

  it('does not expand invisible paint into a hit when a crop is inside an outline hole or only touches a node', () => {
    const outline = document({ ...rectangle(), fill: null, stroke: { color, width: 2 } });
    const hollowCrop = updateImageGeometry(outline, { crop: { x: 15, y: 15, width: 10, height: 10 } });
    expect(hitTestAnnotation(hollowCrop, { x: 0, y: 0 }, { tolerance: 100 })).toBeNull();
    const touching = updateImageGeometry(document(rectangle()), { crop: { x: 0, y: 0, width: 10, height: 10 } });
    expect(hitTestAnnotation(touching, { x: 10, y: 10 }, { tolerance: 100 })).toBeNull();
    const outside = updateImageGeometry(document(rectangle()), { crop: { x: 40, y: 40, width: 10, height: 10 } });
    expect(hitTestAnnotation(outside, { x: 0, y: 0 }, { tolerance: 100 })).toBeNull();
  });

  it('uses transformed line stroke regions and butt caps, including shear and non-uniform scale', () => {
    const line: LineAnnotation = {
      type: 'line', id: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 },
      transform: { a: 2, b: 0, c: 1, d: 3, e: 20, f: 20 },
      opacity: 1, stroke: { color, width: 2 },
    };
    const scene = document(line);
    expect(hitTestAnnotation(scene, { x: 30, y: 22.9 })).toBe('line');
    expect(hitTestAnnotation(scene, { x: 30, y: 23.1 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 30, y: 23.1 }, { tolerance: 0.11 })).toBe('line');
    expect(hitTestAnnotation(scene, { x: 40.4, y: 20 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 40.4, y: 20 }, { tolerance: 0.5 })).toBe('line');
    expect(hitTestAnnotation(scene, { x: 19.6, y: 20 })).toBeNull();
  });

  it('hits freehand paths along segments and round caps without hitting enclosed empty interiors', () => {
    const curve: PathAnnotation = {
      type: 'path', id: 'sharpie',
      points: [{ x: 10, y: 10 }, { x: 40, y: 10 }, { x: 40, y: 40 }],
      transform: identityMatrix(), opacity: 1,
      stroke: { color, width: 6 },
    };
    const scene = document(curve);
    expect(hitTestAnnotation(scene, { x: 25, y: 10 })).toBe('sharpie');
    expect(hitTestAnnotation(scene, { x: 40, y: 25 })).toBe('sharpie');
    // Rounded end cap extends by half stroke width (3px) past (10, 10).
    expect(hitTestAnnotation(scene, { x: 7.5, y: 10 })).toBe('sharpie');
    expect(hitTestAnnotation(scene, { x: 6.5, y: 10 })).toBeNull();
    // Empty corner interior is not filled.
    expect(hitTestAnnotation(scene, { x: 20, y: 28 })).toBeNull();
    // Single-point dot path is hit-testable within its radius.
    const dot: PathAnnotation = {
      type: 'path', id: 'dot',
      points: [{ x: 60, y: 60 }],
      transform: identityMatrix(), opacity: 1,
      stroke: { color, width: 8 },
    };
    expect(hitTestAnnotation(document(dot), { x: 63, y: 60 })).toBe('dot');
    expect(hitTestAnnotation(document(dot), { x: 65, y: 60 })).toBeNull();
  });

  it('tests the actual rotated and reflected shape rather than its axis-aligned bounds', () => {
    const transform = multiplyMatrices(translationMatrix(50, 20), multiplyMatrices(rotationMatrix(Math.PI / 4), scaleMatrix(-1, 1)));
    const scene = document({ ...rectangle(), rect: { x: 0, y: 0, width: 20, height: 10 }, transform });
    expect(hitTestAnnotation(scene, transformPoint({ x: 10, y: 5 }, transform))).toBe('box');
    expect(hitTestAnnotation(scene, { x: 49, y: 6 })).toBeNull();
  });

  it.each([0.25, 4])('measures tolerance as Euclidean canvas distance at zoom %s, including shear', (zoom) => {
    const scene = document(rectangle());
    const viewport: AffineMatrix = { a: zoom, b: 0, c: zoom / 2, d: zoom, e: 50, f: 30 };
    const edge = transformPoint({ x: 30, y: 20 }, viewport);
    const length = Math.hypot(viewport.c, viewport.d);
    function point(distance: number) {
      return { x: edge.x + viewport.d / length * distance, y: edge.y - viewport.c / length * distance };
    }
    expect(hitTestAnnotation(scene, point(3.99), { outputToCanvas: viewport, tolerance: 4 })).toBe('box');
    expect(hitTestAnnotation(scene, point(4.01), { outputToCanvas: viewport, tolerance: 4 })).toBeNull();
    expect(hitTestAnnotation(scene, point(0.1), { outputToCanvas: viewport })).toBeNull();
  });

  it('applies geometry remapping once and respects the rotated crop footprint after viewport transforms', () => {
    const initial = document(rectangle());
    const edited = updateImageGeometry(initial, {
      crop: { x: 5, y: 5, width: 30, height: 30 }, flipX: true, rotation: 0.4,
      outputSize: { width: 80, height: 50 },
    });
    const viewport = multiplyMatrices(translationMatrix(15, 25), scaleMatrix(2));
    const outputPoint = transformPoint({ x: 20, y: 20 }, planImageTransform(edited).sourceToOutput);
    expect(hitTestAnnotation(edited, transformPoint(outputPoint, viewport), { outputToCanvas: viewport })).toBe('box');
    const cover = document({ ...rectangle('cover'), rect: { x: 0, y: 0, width: 100, height: 100 } });
    const diamond = updateImageGeometry(cover, { crop: { x: 2, y: 2, width: 4, height: 4 }, rotation: Math.PI / 4 });
    expect(hitTestAnnotation(diamond, { x: 0.1, y: 0.1 })).toBeNull();
    expect(hitTestAnnotation(diamond, { x: 2.5, y: 2.5 })).toBe('cover');
  });

  it('supports fractional visible regions and ignores collapsed viewport areas even with tolerance', () => {
    const scene = document({ ...rectangle(), rect: { x: 1.25, y: 0.5, width: 0.5, height: 1 } });
    expect(hitTestAnnotation(scene, { x: 1.5, y: 1 })).toBe('box');
    expect(hitTestAnnotation(scene, { x: 1.8, y: 1 }, { tolerance: 0.1 })).toBe('box');
    expect(hitTestAnnotation(scene, { x: 1.5, y: 1 }, { outputToCanvas: scaleMatrix(0, 1), tolerance: 100 })).toBeNull();
    expect(hitTestAnnotation(scene, { x: 10, y: 20 }, {
      outputToCanvas: { a: 1, b: 2, c: 3, d: 6, e: 0.3, f: 0.7 }, tolerance: 100,
    })).toBeNull();
    const tiny = scaleMatrix(1e-200);
    expect(hitTestAnnotation(scene, transformPoint({ x: 1.5, y: 1 }, tiny), { outputToCanvas: tiny })).toBe('box');
  });

  it('validates queries, restored documents, and numeric paint construction without mutating inputs', () => {
    const scene = document(rectangle());
    const saved = JSON.stringify(scene);
    expect(() => hitTestAnnotation(scene, { x: NaN, y: 0 })).toThrow(RangeError);
    for (const tolerance of [-1, NaN, Infinity]) {
      expect(() => hitTestAnnotation(scene, { x: 20, y: 20 }, { tolerance })).toThrow(RangeError);
    }
    expect(() => hitTestAnnotation(scene, { x: 20, y: 20 }, { outputToCanvas: scaleMatrix(Infinity) })).toThrow(RangeError);
    expect(() => hitTestAnnotation(scene, { x: 20, y: 20 }, { outputToCanvas: scaleMatrix(1e308) })).toThrow(RangeError);
    expect(() => hitTestAnnotation({ ...scene, annotations: [{ ...rectangle(), transform: scaleMatrix(0) }] }, { x: 20, y: 20 })).toThrow(RangeError);
    const overflow = document({
      ...rectangle(), rect: { x: 0, y: 10, width: 1e308, height: 20 },
      stroke: { color, width: Number.MAX_VALUE },
    });
    expect(() => hitTestAnnotation(overflow, { x: 20, y: 20 })).toThrow(RangeError);
    const legacy = JSON.parse(saved) as ImageDocument;
    Reflect.deleteProperty(legacy, 'annotations');
    expect(hitTestAnnotation(legacy, { x: 20, y: 20 })).toBeNull();
    expect(JSON.stringify(scene)).toBe(saved);
  });
});
