---
title: "Open-source alternatives to Pintura and Filerobot: JavaScript image editors compared (2026)"
description: "A practical comparison of embeddable JavaScript image editors in 2026: Pintura, Filerobot, TOAST UI, CE.SDK, Cropper.js, react-easy-crop and Quadro. Licenses, frameworks, maintenance and when to pick each."
slug: open-source-javascript-image-editors
---

# Open-source alternatives to Pintura and Filerobot: JavaScript image editors compared (2026)

Sooner or later, most apps that accept image uploads need a way to edit them. A
profile photo needs cropping. A product shot needs rotating. A screenshot needs an
arrow and a note. You can build that yourself, but a good editor takes months, so
most teams reach for a library.

The options look similar on a features page and very different once you install
them. Some are paid. Some only crop. Some bring their own framework along. Some
haven't shipped a release in years.

This post compares the main embeddable image editors for the web as of December
2026. One disclosure up front: we make [Quadro](https://quadro.onwrite.app/),
one of the editors on this list. We've tried to be fair, and we're clear about
where the others are the better choice.

## The short version

| Editor | License | Works with | What it does | Latest release |
| --- | --- | --- | --- | --- |
| Pintura | Commercial | Any framework, with React, Vue, Svelte and Angular adapters | Full editor, plus a video extension | 8.101, Nov 2026 |
| CE.SDK (IMG.LY) | Commercial | Any framework, with adapters | Full design editor | 1.87, Nov 2026 |
| Filerobot Image Editor | MIT | React (the plain-JS build bundles React) | Full editor | 4.9 stable, Dec 2024; v5 in beta |
| TOAST UI Image Editor | MIT | Any framework (built on Fabric.js) | Full editor | 3.15, Apr 2022 |
| Cropper.js | MIT | Any framework | Cropping only | 2.3, Oct 2026 |
| react-easy-crop | MIT | React | Cropping only | 6.2, Nov 2026 |
| Quadro | MIT | Any framework, no adapter needed | Full editor | 0.1, Dec 2026 |

Release dates come from the npm registry. If you only need cropping, skip to the
cropping-only libraries further down.

## What we looked at

- **License and cost.** Can you ship it in a commercial product without paying,
  and what happens if you stop paying?
- **Framework fit.** Does it work in any app, or does it bring React (or something
  else) along with it?
- **Maintenance.** When was the last release? An image editor touches browser APIs
  that keep changing, so a stalled project becomes your problem.
- **Scope.** Crop only, or a full editor with adjustments, filters and annotations?

## Pintura

[Pintura](https://pqina.nl/pintura/) (formerly Doka) is the reference point for
this category, and the reason most people search for "Pintura alternatives". It's
polished, works well on touch screens, and covers nearly everything: cropping,
filters, color adjustments, annotations, stickers, redaction, frames and resizing.
A video editor extension is also available. It ships adapters for React, Vue,
Svelte and Angular, and it's actively maintained.

The catch is the license. Pintura is commercial software. The package on npm is for
testing only and puts a watermark on the editor and its output. Production use
needs a paid license, with personal and yearly team plans; see
[pqina.nl](https://pqina.nl/pintura/) for current pricing.

**Pick it if** you have the budget and want the most complete, most refined editor
available, especially on mobile.

## CE.SDK by IMG.LY

[CE.SDK](https://img.ly/products/creative-sdk) is a different kind of tool: a
full creative editor with templates, design layers and video, closer to an
embedded Canva than to a photo editor. It's commercial, actively developed, and
offers adapters for the major frameworks.

**Pick it if** your users design things (social posts, print, templates), not just
fix photos. For crop-and-adjust on an upload form, it's more than you need.

## Filerobot Image Editor

[Filerobot Image Editor](https://github.com/scaleflex/filerobot-image-editor), by
Scaleflex, is the best-known MIT-licensed full editor. It covers cropping,
rotating, flipping, fine-tuning, filters, annotations (text, shapes, freehand
drawing), watermarks and resizing. If you want a free editor with a long feature
list, it's the obvious first look.

Two things to know before you commit:

- **It's a React component.** The React package expects React, React DOM,
  react-konva and styled-components in your app. The plain-JavaScript package
  lists React and those libraries as its own dependencies, so non-React apps still
  ship React.
- **The current version is in a long beta.** The last stable release, 4.9.1, came
  out in December 2024. Version 5 has been in beta since June 2024, and its
  current beta requires React 19. When we tried Filerobot in onwrite's photo
  gallery, our React 19 app needed the v5 beta and styled-components 6.

**Pick it if** you're in a React app, need features like watermarks, and are fine
with its dependencies.

## TOAST UI Image Editor

[TOAST UI Image Editor](https://github.com/nhn/tui.image-editor), from NHN, was a
popular free choice for years. It's MIT-licensed, framework-independent and built
on Fabric.js, with drawing, shapes, text, filters and cropping.

Its last release, 3.15.3, came out in April 2022. It still works in many apps, but
for a new project, that's a long time without updates in a part of the stack that
depends on changing browser APIs.

**Pick it if** you already use it and it does what you need. For new projects, look
at the others first.

## Cropping-only libraries

If your users only need to crop, a full editor is overkill. Two well-maintained,
MIT-licensed choices:

- **[Cropper.js](https://github.com/fengyuanchen/cropperjs)** works in any
  framework. Version 2 is built from web components. It's mature and widely used.
- **[react-easy-crop](https://github.com/ValentinH/react-easy-crop)** is a small
  React component for crop, zoom and rotate. We use it in onwrite itself for
  cropping images right after upload.

**Pick one of these if** crop (and maybe rotate) is all you need.

## Quadro

[Quadro](https://quadro.onwrite.app/) is the editor we built. It's
MIT-licensed and gives you a full editor with one function call:

```js
import { mountEditor } from '@onwrite/quadro';

const editor = mountEditor(document.querySelector('#editor'), {
  async onExport({ blob, filename }) {
    // blob is the edited image as a PNG: upload it, store it, or download it.
  },
});

await editor.loadImage(file);
```

It covers cropping with aspect-ratio presets, rotating, flipping, resizing,
exposure, brightness, contrast and saturation, eight filter looks, freehand marker
drawing, rectangles, lines and text on the image, with full undo and redo. You can
[try it in the browser](https://quadro.onwrite.app/#playground) without
installing anything.

What makes it different:

- **No framework, no adapters.** It mounts into any HTML element, so it works the
  same way in React, Vue, Svelte or plain JavaScript.
- **No style conflicts.** The interface lives in Shadow DOM: your CSS can't break
  it, and its CSS can't leak into your app. There's no stylesheet to import.
- **No third-party dependencies.** The three Quadro packages depend only on each
  other. In a minimal Vite app, the editor adds about 58 KB of gzipped JavaScript,
  plus a rendering worker that loads separately.
- **Edits never touch the original.** Every edit is stored in a serializable
  document, and the preview and the export follow exactly the same steps, so what
  you see is what you get at full resolution.

It's also brand new, and it has real limits today:

- The interface is in English only, with no localization or theming options yet.
- It exports PNG only, and doesn't keep EXIF metadata.
- Text is a single line, and there are no stickers, watermarks or redaction tools.
- It's tested on desktop Chromium, Firefox and WebKit (Safari's engine). It adapts to small
  containers, but it hasn't been validated on real mobile devices.
- Your bundler needs to support module workers. Vite is tested; check others before
  you rely on them.

**Pick it if** you want a free, full editor that fits any framework and stays out
of your app's styles and dependencies, and the limits above don't get in your way.

## How to choose

- **Budget available, want the best experience:** Pintura.
- **Users design layouts and templates:** CE.SDK.
- **Only need cropping:** Cropper.js, or react-easy-crop in React.
- **React app that needs watermarks or a long feature list:** Filerobot.
- **Free full editor, any framework, minimal footprint:** Quadro.

If you try Quadro, we'd like to hear what's missing. Issues and ideas are welcome on
[GitHub](https://github.com/onwrite/quadro), and the package is on
[npm](https://www.npmjs.com/package/@onwrite/quadro):

```bash
npm install @onwrite/quadro
```
