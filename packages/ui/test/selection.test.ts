import { afterEach, describe, expect, it } from 'vitest';
import { createImageDocument } from '@onwrite/quadro-core';
import { createSelectionOverlay, positionSelectionDelete } from '../src/selection.js';

const cleanup: Element[] = [];
afterEach(() => { for (const svg of cleanup.splice(0)) svg.remove(); });

function fixture() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style.cssText = 'position: fixed; left: 0; top: 0; width: 300px; height: 200px;';
  document.body.append(svg);
  cleanup.push(svg);
  const update = createSelectionOverlay(svg);
  const path = svg.querySelector<SVGPathElement>('path:last-child')!;
  function pointAt(length: number): number[] {
    const local = path.getPointAtLength(length);
    const screen = new DOMPoint(local.x, local.y).matrixTransform(path.getScreenCTM()!);
    const bounds = svg.getBoundingClientRect();
    return [screen.x - bounds.left, screen.y - bounds.top];
  }
  return { svg, update, path, pointAt };
}

describe('selection overlay coordinates', () => {
  it('anchors the delete target in CSS pixels and keeps edge, empty, and transformed selections reachable', () => {
    const stage = document.createElement('div');
    stage.style.cssText = 'position: fixed; width: 300px; height: 200px; left: 0; top: 0;';
    const button = document.createElement('button');
    button.style.cssText = 'position: absolute; width: 36px; height: 36px; padding: 0; border: 0;';
    stage.append(button);
    document.body.append(stage);
    cleanup.push(stage);
    const documentState = createImageDocument({ id: 'source', width: 300, height: 200 }, {}, [
      { type: 'line', id: 'line', start: { x: 100, y: 80 }, end: { x: 100, y: 160 },
        transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, opacity: 1,
        stroke: { width: 4, color: { r: 20, g: 30, b: 40, a: 1 } } },
      { type: 'rectangle', id: 'edge', rect: { x: 0, y: 0, width: 50, height: 20 },
        transform: { a: 0, b: 1, c: -1, d: 0, e: 300, f: 0 }, opacity: 1,
        fill: { r: 20, g: 30, b: 40, a: 1 }, stroke: null },
      { type: 'text', id: 'empty', text: '', fontSize: 20, position: { x: -100, y: -100 },
        transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, opacity: 1,
        fill: { r: 20, g: 30, b: 40, a: 1 } },
    ]);
    const viewport = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
    const size = { width: 600, height: 400 };
    positionSelectionDelete(button, documentState, 'line', viewport, size);
    expect(button.hidden).toBe(false);
    expect(button.getBoundingClientRect().left).toBeCloseTo(82);
    expect(button.getBoundingClientRect().top).toBeCloseTo(30);
    positionSelectionDelete(button, documentState, 'line', { ...viewport, a: 4, d: 4 }, { width: 1200, height: 800 });
    expect(button.getBoundingClientRect().left).toBeCloseTo(82);
    expect(button.getBoundingClientRect().top).toBeCloseTo(30);
    positionSelectionDelete(button, documentState, 'edge', viewport, size);
    expect(button.getBoundingClientRect().right).toBeCloseTo(296);
    expect(button.getBoundingClientRect().top).toBeCloseTo(64); // Below the top-edge selection.
    positionSelectionDelete(button, documentState, 'empty', viewport, size);
    expect(button.hidden).toBe(false);
    expect(button.getBoundingClientRect().left).toBeCloseTo(4);
    expect(button.getBoundingClientRect().top).toBeCloseTo(4);
    positionSelectionDelete(button, documentState, null, viewport, size);
    expect(button.hidden).toBe(true);
  });

  it('composes annotation, viewport, and CSS scaling and clips to the transformed source crop', () => {
    const { svg, update, pointAt } = fixture();
    const document = createImageDocument({ id: 'source', width: 320, height: 200 }, {
      crop: { x: 20, y: 10, width: 100, height: 80 }, rotation: Math.PI / 2, outputSize: { width: 160, height: 200 },
    }, [{
      type: 'rectangle', id: 'rectangle', rect: { x: 10, y: 20, width: 30, height: 15 },
      transform: { a: 0, b: 2, c: -1, d: 0, e: 100, f: 5 }, opacity: 1,
      fill: { r: 20, g: 30, b: 40, a: 1 }, stroke: null,
    }]);
    update(document, 'rectangle', { a: 1.5, b: 0.25, c: 0.5, d: 2, e: 10, f: 20 }, { width: 600, height: 400 });
    expect(pointAt(0)).toEqual([71.25, 45]);
    expect(pointAt(30)).toEqual([86.25, 105]);
    expect(pointAt(45)).toEqual([75, 103.125]);
    expect(pointAt(75)).toEqual([60, 43.125]);
    expect(Array.from(svg.querySelector('polygon')!.points, (point) => [point.x, point.y])).toEqual([
      [250, 60], [350, 460], [110, 420], [10, 20],
    ]);
  });

  it('follows transformed line endpoints and hides when selection is cleared or absent', () => {
    const { svg, update, path, pointAt } = fixture();
    const document = createImageDocument({ id: 'source', width: 100, height: 100 }, {}, [{
      type: 'line', id: 'line', start: { x: 20, y: 10 }, end: { x: 60, y: 30 },
      transform: { a: 1, b: 0.5, c: -0.25, d: 2, e: 8, f: -4 }, opacity: 1,
      stroke: { width: 4, color: { r: 20, g: 30, b: 40, a: 1 } },
    }]);
    const viewport = { a: 2, b: 0, c: 0, d: 2, e: 20, f: 10 };
    const size = { width: 600, height: 400 };
    const outline = svg.querySelector('[data-outline]')!;
    update(document, 'line', viewport, size);
    expect(pointAt(0)).toEqual([35.5, 31]);
    expect(pointAt(path.getTotalLength())).toEqual([70.5, 91]);
    const handles = svg.querySelector('[data-line-handles]')!;
    expect(handles.getAttribute('visibility')).toBe('visible');
    expect(svg.querySelector('[data-resize-handles]')!.getAttribute('visibility')).toBe('hidden');
    for (const [endpoint, x, y] of [['start', 35.5, 31], ['end', 70.5, 91]] as const) {
      const target = handles.querySelector(`[data-line-endpoint="${endpoint}"] ellipse:first-child`)!;
      const visible = handles.querySelector(`[data-line-endpoint="${endpoint}"] ellipse:last-child`)!;
      const bounds = visible.getBoundingClientRect();
      expect(bounds.left + bounds.width / 2).toBeCloseTo(x);
      expect(bounds.top + bounds.height / 2).toBeCloseTo(y);
      // Firefox includes the 1.5px outline in SVG client bounds.
      expect(bounds.width).toBeGreaterThanOrEqual(10);
      expect(bounds.width).toBeLessThanOrEqual(11.5);
      expect(bounds.height).toBeCloseTo(bounds.width);
      expect(target.getBoundingClientRect().width).toBeCloseTo(22);
    }
    expect(outline.getAttribute('visibility')).toBe('visible');
    // Increasing bitmap density and zoom changes positions, not CSS hit-target size.
    const initialSize = handles.querySelector('ellipse:last-child')!.getBoundingClientRect();
    update(document, 'line', { ...viewport, a: 6, d: 6 }, { width: 1200, height: 800 });
    const zoomed = handles.querySelector('ellipse:last-child')!.getBoundingClientRect();
    expect(zoomed.width).toBeCloseTo(initialSize.width);
    expect(zoomed.height).toBeCloseTo(initialSize.height);
    update(document, null, viewport, size);
    expect(outline.getAttribute('visibility')).toBe('hidden');
    expect(handles.getAttribute('visibility')).toBe('hidden');
    update(null, 'line', viewport, size);
    expect(outline.getAttribute('visibility')).toBe('hidden');
  });
});
