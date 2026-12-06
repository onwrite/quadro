import { mountEditor } from '@onwrite/quadro';
import type { ImageEditor } from '@onwrite/quadro';
import northernLightsUrl from '../../examples/vanilla/src/assets/northern-lights.jpg';
import mountainLakeUrl from './assets/mountain-lake.jpg';
import alpineLakeUrl from './assets/alpine-lake.jpg';
import sunsetLakeUrl from './assets/sunset-lake.jpg';
import { copiedSnippets, docsHtml, renderFrameworkCode } from './docs-content.js';
import './style.css';

type LayoutMode = 'panel' | 'stage';
type SampleKey = 'northern-lights' | 'mountain-lake' | 'alpine-lake' | 'sunset-lake';

const samples: Record<SampleKey, { name: string; url: string }> = {
  'northern-lights': { name: 'Northern lights', url: northernLightsUrl },
  'mountain-lake': { name: 'Zermatt', url: mountainLakeUrl },
  'alpine-lake': { name: 'Alpine lake', url: alpineLakeUrl },
  'sunset-lake': { name: 'Sunset', url: sunsetLakeUrl },
};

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

// Inject documentation content
const docsContainer = document.querySelector<HTMLElement>('[data-docs-content]')!;
docsContainer.innerHTML = docsHtml;

// Package manager install switcher
const installCmd = document.querySelector<HTMLElement>('[data-install-cmd]')!;
const copyInstallBtn = document.querySelector<HTMLButtonElement>('[data-copy-install]')!;
const pmButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-pm]')];
let activePm = 'pnpm';

for (const button of pmButtons) {
  button.addEventListener('click', () => {
    activePm = button.dataset.pm!;
    for (const candidate of pmButtons) {
      candidate.setAttribute('aria-selected', String(candidate === button));
    }
    installCmd.textContent = installCommands[activePm] ?? installCommands.pnpm!;
  });
}

copyInstallBtn.addEventListener('click', () => {
  void copyText(copyInstallBtn, installCommands[activePm] ?? installCommands.pnpm!);
});

// Framework integration tabs
const fwCodeEl = document.querySelector<HTMLElement>('[data-fw-code]')!;
const fwCopyBtn = document.querySelector<HTMLButtonElement>('[data-fw-copy]')!;
const fwButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-fw]')];
let activeFrameworkCode = '';

function selectFramework(key: string): void {
  const rendered = renderFrameworkCode(key);
  activeFrameworkCode = rendered.code;
  fwCodeEl.innerHTML = rendered.highlighted;
  for (const button of fwButtons) {
    button.setAttribute('aria-selected', String(button.dataset.fw === key));
  }
}

for (const button of fwButtons) {
  button.addEventListener('click', () => selectFramework(button.dataset.fw!));
}
fwCopyBtn.addEventListener('click', () => void copyText(fwCopyBtn, activeFrameworkCode));
selectFramework('vanilla');

// Generic code block copy buttons
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy-index]')) {
  button.addEventListener('click', () => {
    const raw = copiedSnippets[Number(button.dataset.copyIndex)] ?? '';
    void copyText(button, raw);
  });
}

// Live Quadro playground
const editorHost = document.querySelector<HTMLElement>('#live-editor')!;
const layoutButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-layout-choice]')];
const sampleButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-sample-choice]')];
const exportBanner = document.querySelector<HTMLElement>('[data-export-result]')!;
const exportThumb = document.querySelector<HTMLImageElement>('[data-export-thumb]')!;
const exportDetails = document.querySelector<HTMLElement>('[data-export-details]')!;
const exportDownload = document.querySelector<HTMLAnchorElement>('[data-export-download]')!;
const exportDismiss = document.querySelector<HTMLButtonElement>('[data-export-dismiss]')!;

let currentLayout: LayoutMode = new URLSearchParams(location.search).get('layout') === 'stage' ? 'stage' : 'panel';
let currentSample: SampleKey = 'northern-lights';
let editor: ImageEditor | null = null;
let exportObjectUrl: string | null = null;

function revokeExportUrl(): void {
  if (exportObjectUrl) {
    URL.revokeObjectURL(exportObjectUrl);
    exportObjectUrl = null;
  }
}

function syncPlaygroundButtons(): void {
  for (const button of layoutButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.layoutChoice === currentLayout));
  }
  for (const button of sampleButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.sampleChoice === currentSample));
  }
}

async function loadActiveSample(instance: ImageEditor): Promise<void> {
  try {
    const blob = await loadSampleBlob(currentSample);
    if (editor !== instance) return;
    await instance.loadImage(blob, samples[currentSample].name);
  } catch {
    // Editor displays its own status message if decode fails.
  }
}

function mountPlayground(): void {
  editor?.destroy();
  const instance = mountEditor(editorHost, {
    layout: currentLayout,
    async onExport({ blob, filename }) {
      revokeExportUrl();
      const url = URL.createObjectURL(blob);
      exportObjectUrl = url;
      let dims = '';
      try {
        const bitmap = await createImageBitmap(blob);
        dims = `${bitmap.width} × ${bitmap.height} · `;
        bitmap.close();
      } catch {
        // Ignore dimension decode failures.
      }
      exportThumb.src = url;
      exportDetails.textContent = `${filename} · ${dims}${formatBytes(blob.size)}`;
      exportDownload.href = url;
      exportDownload.download = filename;
      exportBanner.hidden = false;
    },
  });
  editor = instance;
  syncPlaygroundButtons();
  void loadActiveSample(instance);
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
    const next = button.dataset.sampleChoice as SampleKey;
    currentSample = next;
    syncPlaygroundButtons();
    if (editor) void loadActiveSample(editor);
  });
}

exportDismiss.addEventListener('click', () => {
  exportBanner.hidden = true;
  revokeExportUrl();
});

mountPlayground();

// Sticky TOC scroll spy
const tocLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-toc] a')];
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
        link.setAttribute('aria-current', String(link.getAttribute('href') === id));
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
