import { createImageDocument, updateImageFilter } from '@onwrite/quadro-core';
import { createCanvasRenderer } from '@onwrite/quadro-browser';
import { mountEditor } from '@onwrite/quadro';
import type { ImageEditor, ImageEditorExport, ImageEditorOptions } from '@onwrite/quadro';
import northernLightsUrl from '../../examples/vanilla/src/assets/northern-lights.jpg';
import mountainLakeUrl from './assets/mountain-lake.jpg';
import alpineLakeUrl from './assets/alpine-lake.jpg';
import sunsetLakeUrl from './assets/sunset-lake.jpg';
import { copiedSnippets, renderFrameworkCode } from './docs-content.js';
import { startHero } from './hero.js';
import './style.css';

type LayoutMode = 'panel' | 'stage';
type EditorMode = 'full' | 'crop';
type SampleKey = 'northern-lights' | 'mountain-lake' | 'alpine-lake' | 'sunset-lake';

// The file name becomes the export's suggested name, e.g. alpine-lake-edited.png.
const samples: Record<SampleKey, { file: string; url: string }> = {
  'northern-lights': { file: 'northern-lights.jpg', url: northernLightsUrl },
  'mountain-lake': { file: 'zermatt.jpg', url: mountainLakeUrl },
  'alpine-lake': { file: 'alpine-lake.jpg', url: alpineLakeUrl },
  'sunset-lake': { file: 'sunset.jpg', url: sunsetLakeUrl },
};

// Matches the crop dialog recipe in docs-content.ts.
const cropDialogOptions = {
  cropOnly: true,
  cropPresets: [
    { label: 'Original', ratio: 'original' },
    { label: '1.91:1', ratio: 1200 / 630 },
    { label: '16:9', ratio: 16 / 9 },
    { label: '4:3', ratio: 4 / 3 },
    { label: '1:1', ratio: 1 },
  ],
  labels: {
    done: 'Crop & upload',
    doneLabel: 'Crop and upload the image',
    doneTitle: 'Crop and upload the image',
  },
} satisfies Partial<ImageEditorOptions>;

const installCommands: Record<string, string> = {
  pnpm: 'pnpm add @onwrite/quadro',
  npm: 'npm install @onwrite/quadro',
  yarn: 'yarn add @onwrite/quadro',
};

const sampleBlobs = new Map<SampleKey, Blob>();

async function loadSampleBlob(key: SampleKey): Promise<Blob> {
  const cached = sampleBlobs.get(key);
  if (cached) return cached;
  const response = await fetch(samples[key].url);
  if (!response.ok) throw new Error(`Unable to load sample image (${response.status}).`);
  const blob = await response.blob();
  sampleBlobs.set(key, blob);
  return blob;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyText(button: HTMLButtonElement, value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  const previous = button.textContent;
  button.textContent = 'Copied';
  button.dataset.copied = 'true';
  window.setTimeout(() => {
    button.textContent = previous;
    delete button.dataset.copied;
  }, 1600);
}

/** Tabs with arrow-key, Home, and End movement and one tab stop, per the ARIA tabs pattern. */
function bindTabs(tabs: HTMLButtonElement[], onSelect: (tab: HTMLButtonElement) => void): void {
  const select = (tab: HTMLButtonElement): void => {
    for (const candidate of tabs) {
      candidate.setAttribute('aria-selected', String(candidate === tab));
      candidate.tabIndex = candidate === tab ? 0 : -1;
    }
    onSelect(tab);
  };
  for (const [index, tab] of tabs.entries()) {
    tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      const moves: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 };
      const target = moves[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = tabs[(target + tabs.length) % tabs.length]!;
      next.focus();
      select(next);
    });
  }
}

// The docs are prerendered into index.html at build time (see vite.config.ts);
// importing docs-content still fills copiedSnippets in the same order.

// Package manager install switcher
const installCmd = document.querySelector<HTMLElement>('[data-install-cmd]')!;
const copyInstallBtn = document.querySelector<HTMLButtonElement>('[data-copy-install]')!;
let activePm = 'pnpm';

bindTabs([...document.querySelectorAll<HTMLButtonElement>('[data-pm]')], (tab) => {
  activePm = tab.dataset.pm!;
  installCmd.textContent = installCommands[activePm] ?? installCommands.pnpm!;
});

copyInstallBtn.addEventListener('click', () => {
  void copyText(copyInstallBtn, installCommands[activePm] ?? installCommands.pnpm!);
});

// Framework integration tabs
const fwCodeEl = document.querySelector<HTMLElement>('[data-fw-code]')!;
const fwCopyBtn = document.querySelector<HTMLButtonElement>('[data-fw-copy]')!;
let activeFrameworkCode = renderFrameworkCode('vanilla').code;

bindTabs([...document.querySelectorAll<HTMLButtonElement>('[data-fw]')], (tab) => {
  const rendered = renderFrameworkCode(tab.dataset.fw!);
  activeFrameworkCode = rendered.code;
  fwCodeEl.innerHTML = rendered.highlighted;
});
fwCopyBtn.addEventListener('click', () => void copyText(fwCopyBtn, activeFrameworkCode));

// Generic code block copy buttons
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy-index]')) {
  button.addEventListener('click', () => {
    const raw = copiedSnippets[Number(button.dataset.copyIndex)] ?? '';
    void copyText(button, raw);
  });
}

// Live Quadro playground
const editorHost = document.querySelector<HTMLElement>('#live-editor')!;
const editorFrame = document.querySelector<HTMLElement>('[data-editor-frame]')!;
const layoutGroup = document.querySelector<HTMLElement>('[data-layout-group]')!;
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode-choice]')];
const modeTips = [...document.querySelectorAll<HTMLElement>('[data-mode-tip]')];
const layoutButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-layout-choice]')];
const sampleButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-sample-choice]')];
const exportDialog = document.querySelector<HTMLDialogElement>('[data-export-dialog]')!;
const exportImage = document.querySelector<HTMLImageElement>('[data-export-image]')!;
const exportFilename = document.querySelector<HTMLElement>('[data-export-filename]')!;
const exportBlob = document.querySelector<HTMLElement>('[data-export-blob]')!;
const exportPixels = document.querySelector<HTMLElement>('[data-export-pixels]')!;
const exportDownload = document.querySelector<HTMLAnchorElement>('[data-export-download]')!;
const ambient = document.querySelector<HTMLCanvasElement>('[data-ambient]')!;

let currentMode: EditorMode = 'full';
let currentLayout: LayoutMode = new URLSearchParams(location.search).get('layout') === 'stage' ? 'stage' : 'panel';
let currentSample: SampleKey = 'alpine-lake';
let editor: ImageEditor | null = null;
// One export URL stays alive so Download works after the dialog closes.
let exportObjectUrl: string | null = null;

function revokeExportUrl(): void {
  if (exportObjectUrl) {
    URL.revokeObjectURL(exportObjectUrl);
    exportObjectUrl = null;
  }
}

function syncPlaygroundControls(): void {
  for (const button of modeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.modeChoice === currentMode));
  }
  for (const tip of modeTips) tip.hidden = tip.dataset.modeTip !== currentMode;
  // A crop-only editor has one layout at every width.
  layoutGroup.hidden = currentMode === 'crop';
  editorFrame.dataset.mode = currentMode;
  for (const button of layoutButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.layoutChoice === currentLayout));
  }
  for (const button of sampleButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.sampleChoice === currentSample));
  }
}

/** Lights the space behind the editor with the photo's own colors. */
function paintAmbient(): void {
  const thumbnail = document.querySelector<HTMLImageElement>(`[data-sample-choice="${currentSample}"] img`)!;
  const paint = (): void => ambient.getContext('2d')!.drawImage(thumbnail, 0, 0, ambient.width, ambient.height);
  if (thumbnail.complete) paint();
  else thumbnail.addEventListener('load', paint, { once: true });
}

async function loadActiveSample(instance: ImageEditor): Promise<void> {
  try {
    const blob = await loadSampleBlob(currentSample);
    if (editor !== instance) return;
    await instance.loadImage(blob, samples[currentSample].file);
  } catch {
    // Editor displays its own status message if decode fails.
  }
}

async function showExport({ blob, filename }: ImageEditorExport): Promise<void> {
  revokeExportUrl();
  const url = URL.createObjectURL(blob);
  exportObjectUrl = url;
  let pixels = 'Unknown';
  try {
    const bitmap = await createImageBitmap(blob);
    pixels = `${bitmap.width} × ${bitmap.height} px`;
    bitmap.close();
  } catch {
    // Ignore dimension decode failures.
  }
  exportImage.src = url;
  exportFilename.textContent = filename;
  exportBlob.textContent = `${blob.type || 'image/png'} · ${formatBytes(blob.size)}`;
  exportPixels.textContent = pixels;
  exportDownload.href = url;
  exportDownload.download = filename;
  if (!exportDialog.open) exportDialog.showModal();
}

function mountPlayground(): void {
  editor?.destroy();
  const instance = mountEditor(editorHost, {
    ...(currentMode === 'crop' ? cropDialogOptions : { layout: currentLayout }),
    onExport: showExport,
  });
  editor = instance;
  syncPlaygroundControls();
  void loadActiveSample(instance);
}

function setMode(next: EditorMode): void {
  if (next === currentMode) return;
  currentMode = next;
  mountPlayground();
}

for (const button of modeButtons) {
  button.addEventListener('click', () => setMode(button.dataset.modeChoice as EditorMode));
}

// Links such as "Try it in the playground" switch the mode before the page scrolls.
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-playground-mode]')) {
  link.addEventListener('click', () => setMode(link.dataset.playgroundMode as EditorMode));
}

for (const button of layoutButtons) {
  button.addEventListener('click', () => {
    const next = button.dataset.layoutChoice as LayoutMode;
    if (next === currentLayout) return;
    currentLayout = next;
    mountPlayground();
  });
}

for (const button of sampleButtons) {
  button.addEventListener('click', () => {
    currentSample = button.dataset.sampleChoice as SampleKey;
    syncPlaygroundControls();
    paintAmbient();
    if (editor) void loadActiveSample(editor);
  });
}

// A click on the backdrop lands on the dialog element itself.
exportDialog.addEventListener('click', (event) => {
  if (event.target === exportDialog) exportDialog.close();
});

mountPlayground();
paintAmbient();

// The hero is decoration: without it, the page still reads and works.
startHero().catch((error: unknown) => console.error('The hero could not start.', error));

// The top bar gets a background once the page scrolls under it.
const topbar = document.querySelector<HTMLElement>('[data-topbar]')!;
const syncTopbar = (): void => void topbar.toggleAttribute('data-scrolled', window.scrollY > 24);
window.addEventListener('scroll', syncTopbar, { passive: true });
syncTopbar();

document.querySelector<HTMLImageElement>('[data-onwrite-photo]')!.src = northernLightsUrl;

// The compare tile: Quadro renders the edited half when it first comes near the screen.
const compare = document.querySelector<HTMLElement>('[data-compare]')!;
const compareRange = compare.querySelector<HTMLInputElement>('input')!;
const syncCompare = (): void => compare.style.setProperty('--split', `${compareRange.value}%`);
compareRange.addEventListener('input', syncCompare);
syncCompare();

async function renderCompare(): Promise<void> {
  const image = compare.querySelector('img')!;
  await image.decode();
  const photo = await createImageBitmap(image);
  const renderer = createCanvasRenderer('compare', photo);
  const original = createImageDocument({ id: 'compare', width: photo.width, height: photo.height });
  renderer.render(compare.querySelector('canvas')!, updateImageFilter(original, { name: 'noir', strength: 1 }));
  renderer.dispose();
  photo.close();
}

const compareObserver = new IntersectionObserver(([entry]) => {
  if (!entry!.isIntersecting) return;
  compareObserver.disconnect();
  void renderCompare();
}, { rootMargin: '400px' });
compareObserver.observe(compare);

// Sticky TOC scroll spy
const tocNav = document.querySelector<HTMLElement>('[data-toc]')!;
const tocLinks = [...tocNav.querySelectorAll<HTMLAnchorElement>('a')];
const sections = tocLinks
  .map((link) => document.querySelector<HTMLElement>(link.getAttribute('href')!))
  .filter((section): section is HTMLElement => section !== null);

if ('IntersectionObserver' in window && sections.length > 0) {
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!visible) return;
      const id = `#${visible.target.id}`;
      for (const link of tocLinks) {
        const current = link.getAttribute('href') === id;
        link.setAttribute('aria-current', String(current));
        // On narrow screens the TOC is a horizontal strip: keep the current link in view.
        if (current && tocNav.scrollWidth > tocNav.clientWidth) {
          const navBox = tocNav.getBoundingClientRect();
          const linkBox = link.getBoundingClientRect();
          const left = tocNav.scrollLeft + linkBox.left - navBox.left - (navBox.width - linkBox.width) / 2;
          tocNav.scrollTo({ left, behavior: 'smooth' });
        }
      }
    },
    { rootMargin: '-84px 0px -65% 0px', threshold: 0 },
  );
  for (const section of sections) observer.observe(section);
}

window.addEventListener('pagehide', () => {
  editor?.destroy();
  editor = null;
  revokeExportUrl();
}, { once: true });
