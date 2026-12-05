import { mountEditor } from '@onwrite/quadro';
import { sampleImage } from './sample.js';
import view from './view.html?raw';
import './style.css';

/** The host owns page content, the sample image, and saving the exported PNG. */
export function mountDemo(root: HTMLElement): () => void {
  const page = document.createElement('div');
  page.innerHTML = view;
  root.append(page);
  const downloads = new Map<string, number>();
  const events = new AbortController();
  let disposed = false;
  // ?layout=stage previews the stage layout; the panel layout is the default.
  const layout = new URLSearchParams(location.search).get('layout') === 'stage' ? 'stage' : 'panel';
  // The footer's layout links reload the demo with the other layout; mark the current one.
  for (const link of page.querySelectorAll<HTMLAnchorElement>('[data-layout-link]')) {
    if (link.dataset.layoutLink === layout) link.setAttribute('aria-current', 'page');
  }
  const editor = mountEditor(page.querySelector<HTMLElement>('[data-editor]')!, {
    layout,
    onExport({ blob, filename }) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.hidden = true;
      page.append(anchor);
      anchor.click();
      anchor.remove();
      downloads.set(url, window.setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(url); }, 60_000));
    },
  });

  function useSample(): void {
    void editor.loadImage(sampleImage(), 'Northern lights').catch(() => {});
  }

  page.querySelector('[data-sample]')!.addEventListener('click', useSample, { signal: events.signal });
  useSample();

  return () => {
    if (disposed) return;
    disposed = true;
    events.abort();
    editor.destroy();
    for (const [url, timeout] of downloads) {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
    }
    downloads.clear();
    page.remove();
  };
}
