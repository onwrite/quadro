import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { mountEditor } from '../src/index.js';
import type { ImageEditorExport, ImageEditorOptions } from '../src/index.js';

const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  vi.restoreAllMocks();
  await commands.uiPointer('release');
});

function imageCanvas(width = 24, height = 16): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(80, 120, 160)';
  context.fillRect(0, 0, width, height);
  return canvas;
}

async function imageFile(name = 'photo.png', width = 24, height = 16): Promise<File> {
  const canvas = imageCanvas(width, height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('PNG encoding failed.')), 'image/png',
  ));
  return new File([blob], name, { type: 'image/png' });
}

function fixture(options: ImageEditorOptions = { onExport() {} }, width = 900) {
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  const sibling = document.createElement('button');
  sibling.textContent = 'Host control';
  container.append(sibling);
  document.body.append(container);
  const editor = mountEditor(container, options);
  const host = container.querySelector<HTMLElement>('[data-image-editor]')!;
  const root = host.shadowRoot!;
  function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const value = root.querySelector<T>(selector);
    if (!value) throw new Error(`Missing test control: ${selector}`);
    return value;
  }
  cleanup.push(() => container.remove(), editor.destroy);
  return { editor, root, container, host, sibling, element };
}

function escape(target: HTMLElement): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
}

describe('embeddable editor', () => {
  it('isolates styles, layout, history, and teardown between instances while preserving host content', async () => {
    const style = document.createElement('style');
    style.textContent = 'button { font-size: 37px !important; background: rgb(255, 0, 255) !important; }';
    document.head.append(style);
    cleanup.push(() => style.remove());
    const first = fixture(undefined, 480);
    const second = fixture();
    expect(first.container.contains(first.sibling)).toBe(true);
    expect(first.element<HTMLButtonElement>('[data-export]').disabled).toBe(true);
    expect(getComputedStyle(first.sibling).fontSize).toBe('37px');
    expect(getComputedStyle(first.element('[data-export]')).fontSize).toBe('12px');
    expect(getComputedStyle(first.element('.sidebar')).borderLeftWidth).toBe('0px');
    expect(getComputedStyle(second.element('.sidebar')).borderLeftWidth).toBe('1px');
    await first.editor.loadImage(await imageFile('first.png'));
    await second.editor.loadImage(imageCanvas(16, 32), 'second.png');
    first.element('[data-rectangle]').click();
    expect(first.element('[data-count]').textContent).toBe('1');
    expect(second.element('[data-count]').textContent).toBe('0');
    expect(second.element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    const panelId = first.element('[data-brightness]').getAttribute('aria-controls')!;
    expect(first.root.getElementById(panelId)).toBe(first.element('[data-brightness-controls]'));
    first.editor.destroy(); first.editor.destroy();
    expect(first.container.children.length).toBe(1);
    expect(first.container.firstElementChild).toBe(first.sibling);
    expect(first.host.isConnected).toBe(false);
    second.element('[data-orientation="right"]').click();
    expect(second.element('[data-image-info]').textContent).toContain('second.png · 32 × 16');
    await expect(first.editor.loadImage(await imageFile())).rejects.toThrow('destroyed');
  });

  it('limits Escape to the focused editor when two adjustment or crop panels are open', async () => {
    const first = fixture(); const second = fixture();
    await first.editor.loadImage(await imageFile());
    await second.editor.loadImage(await imageFile());
    first.element('[data-brightness]').click();
    second.element('[data-brightness]').click();
    escape(second.element('[data-brightness-slider]'));
    expect(second.element('[data-brightness-controls]').hidden).toBe(true);
    expect(first.element('[data-brightness-controls]').hidden).toBe(false);
    first.element('[data-brightness-cancel]').click();
    first.element('[data-crop]').click();
    second.element('[data-crop]').click();
    escape(first.element('[data-crop-field="x"]'));
    expect(first.element('[data-crop-controls]').hidden).toBe(true);
    expect(second.element('[data-crop-controls]').hidden).toBe(false);
    expect(second.root.activeElement).not.toBe(first.element('[data-crop]'));
  });

  it('cancels SVG gestures with Escape after focus started outside the editor', async () => {
    const { editor, root, sibling, element } = fixture();
    await editor.loadImage(imageCanvas(100, 80));
    element('[data-rectangle]').click();
    const canvas = element<HTMLCanvasElement>('[data-preview]');
    const handle = root.querySelector<SVGEllipseElement>('[data-resize-corner="se"] ellipse:last-child')!;
    await expect.poll(() => handle.getBoundingClientRect().width).toBeGreaterThan(0);
    const originalLeft = handle.getBoundingClientRect().left;
    const position = (target: Element) => {
      const box = target.getBoundingClientRect(); const bounds = canvas.getBoundingClientRect();
      return { x: box.left + box.width / 2 - bounds.left, y: box.top + box.height / 2 - bounds.top };
    };
    sibling.focus();
    const start = position(handle);
    await commands.uiPointer('down', start.x, start.y);
    await commands.uiPointer('move', start.x + 12, start.y + 8);
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(element<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    await expect.poll(() => handle.getBoundingClientRect().left).toBeCloseTo(originalLeft);

    element('[data-crop]').click();
    const corner = root.querySelector('[data-crop-corner="se"] ellipse:last-child')!;
    const cropStart = position(corner);
    sibling.focus();
    await commands.uiPointer('down', cropStart.x, cropStart.y);
    await commands.uiPointer('move', cropStart.x - 12, cropStart.y - 8);
    await userEvent.keyboard('{Escape}');
    await commands.uiPointer('release');
    expect(element('[data-crop-controls]').hidden).toBe(true);
    expect(element('[data-image-info]').textContent).toContain('100 × 80');
  });

  it('delivers an edited PNG and captured filename to the host, including asynchronous export handling', async () => {
    const results: ImageEditorExport[] = [];
    let finish: (() => void) | undefined;
    const { editor, element } = fixture({ onExport(result) {
      results.push(result);
      return new Promise<void>(resolve => { finish = resolve; });
    } });
    await editor.loadImage(await imageFile('portrait.png'));
    element('[data-orientation="right"]').click();
    element('[data-brightness]').click();
    const slider = element<HTMLInputElement>('[data-brightness-slider]');
    slider.value = '50'; slider.dispatchEvent(new Event('input'));
    element('[data-brightness-apply]').click();
    element('[data-export]').click();
    await expect.poll(() => results.length).toBe(1);
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(true);
    const result = results[0]!;
    expect(result.filename).toBe('portrait-edited.png');
    expect(result.blob.type).toBe('image/png');
    const bitmap = await createImageBitmap(result.blob);
    try {
      expect([bitmap.width, bitmap.height]).toEqual([16, 24]);
      const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 24;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      expect(Array.from(context.getImageData(8, 12, 1, 1).data)).toEqual([40, 60, 80, 255]);
    } finally { bitmap.close(); }
    await editor.loadImage(await imageFile('replacement.png', 12, 8));
    finish!();
    await expect.poll(() => element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    expect(element('[data-image-info]').textContent).toContain('replacement.png · 12 × 8');
    expect(element('[data-message]').textContent).toContain('Opened replacement.png');
    expect(results).toHaveLength(1);
  });

  it('reports callback and decode failures without losing the current image or disabling future exports', async () => {
    const onExport = vi.fn().mockRejectedValueOnce(new Error('Host could not save the PNG.')).mockResolvedValue(undefined);
    const { editor, element } = fixture({ onExport });
    await editor.loadImage(await imageFile());
    element('[data-line]').click();
    await expect(editor.loadImage(new Blob(['broken']), 'broken.png')).rejects.toThrow();
    expect(element('[data-count]').textContent).toBe('1');
    expect(element('[data-image-info]').textContent).toContain('photo.png');
    element('[data-export]').click();
    await expect.poll(() => element('[data-message]').textContent).toContain('Host could not save the PNG.');
    expect(element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
    element('[data-export]').click();
    await expect.poll(() => onExport.mock.calls.length).toBe(2);
    await expect.poll(() => element<HTMLButtonElement>('[data-export]').disabled).toBe(false);
  });

  it('closes superseded and late private bitmaps through overlapping loads, destruction, and remounting', async () => {
    const first = await createImageBitmap(new ImageData(20, 10));
    const second = await createImageBitmap(new ImageData(30, 15));
    const late = await createImageBitmap(new ImageData(40, 20));
    cleanup.push(() => { first.close(); second.close(); late.close(); });
    const closed = [first, second, late].map(bitmap => vi.spyOn(bitmap, 'close'));
    const pending: ((bitmap: ImageBitmap) => void)[] = [];
    const decode = vi.spyOn(globalThis, 'createImageBitmap').mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const { editor, element, container, sibling } = fixture();
    const older = editor.loadImage(new Blob(), 'first.png');
    const newer = editor.loadImage(new Blob(), 'second.png');
    pending[1]!(second); await newer;
    pending[0]!(first); await older;
    expect(closed[0]).toHaveBeenCalledOnce();
    expect(element('[data-image-info]').textContent).toContain('second.png · 30 × 15');
    const last = editor.loadImage(new Blob(), 'late.png');
    editor.destroy();
    expect(closed[1]).toHaveBeenCalledOnce();
    pending[2]!(late); await last;
    expect(closed[2]).toHaveBeenCalledOnce();
    expect(container.children.length).toBe(1);
    expect(container.firstElementChild).toBe(sibling);
    decode.mockRestore();
    const next = mountEditor(container, { onExport() {} });
    cleanup.push(next.destroy);
    await next.loadImage(await imageFile('remounted.png'));
    expect(container.querySelector('[data-image-editor]')!.shadowRoot!.querySelector('[data-image-info]')!.textContent).toContain('remounted.png');
  });
});
