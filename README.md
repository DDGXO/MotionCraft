<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-095.svg"><img src="assets/icons/logo-light.svg" alt="MotionCraft" width="320"></picture>
</p>

<h1 align="center">MotionCraft</h1>

<p align="center"><strong>Make motion graphics in your browser, and keep the project file readable.</strong></p>

MotionCraft is a web-based motion editor for building animated scenes
layer by layer: shapes, text, media, and a camera on a timeline, with
keyframes, effects, and speed curves shaping how everything moves. It
renders with WebGL, exports video without leaving the browser, and
saves your work as plain JSON you can open, read, and diff.

<p align="center">
  <img src="https://img.shields.io/badge/status-alpha%200.0.1-2FBF71" alt="Status: alpha 0.0.1">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-2FBF71" alt="License: AGPL-3.0-only">
</p>

<p align="center">
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/FEATURES.md">Features</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="addon/README.md">Addons</a> ·
  <a href="docs/LICENSE.md">License</a>
</p>

## Project status

MotionCraft is **alpha, version 0.0.1**. The editor already does real
work end to end — build a scene, animate it, export it — but it is
young: expect rough edges, expect things to move, and keep your own
copies of anything precious. The project format is versioned so older
projects keep opening as it grows.

## What it is

A motion editor that runs in the browser, served by a small Node
server that stores your projects and hosts addons. There is no build
step to get started and no account to make: run the server, open the
page, start animating. Projects live on your own machine, each with
its own `/project/<id>` address.

## Editing

<p align="center">
  <img src="docs/images/editor.png" alt="The MotionCraft editor: preview on top, timeline below, inspector panels on the right" width="900">
</p>

<p align="center"><em>Inside the editor: the preview, the layer timeline, and the inspector panels.</em></p>

- **Timeline like you know it:** layers stacked on a timeline with a
  playhead, trimming, bookmarks, and retiming. Keyframe times are
  plain seconds from the layer's start, so stretching a layer never
  drags its keyframes around.
- **Keyframes with real curves:** animate per property, pick an easing
  preset or draw your own cubic-bezier curve in the curve editor.
- **Layers for everything:** shape, text, media, audio, group,
  embedded scene, null object, camera, and drawing layers, with
  parenting, duplication, copy and paste, and multi-select.
- **Shapes that stay editable:** 19 parametric shapes with editable
  points and handles, plus freehand drawing when a shape is not what
  you need.
- **Text that behaves:** text layers you can style and animate like
  any other layer.
- **A camera in the scene:** add a camera layer, switch between
  perspective and parallel views, and move through the scene instead
  of moving every layer by hand.
- **Panels that say what they do:** the inspector groups controls
  under Layer Content, Appearance, Motion, and Timing & Sound, with
  Fill Style, Outline & Shadow, Blend & Transparency, Point
  Editor, Shape Settings, Camera Controls, Vector Sketch,
  Transform, Audio Levels, Effects, and Layer Timing each one tap
  away where they apply.
- **Borders and shadows built in:** outline and shadow controls live
  on the layer, next to its fill and blending, not buried in an
  effect.
- **Speed curves:** shape how a layer plays through its own time —
  speed up, slow down, freeze, or reverse — from Layer Timing.

## Effects

The catalog ships **196 effects across 13 categories**: Tone and
Exposure; Colour Lab; Cutout, Keying and Fades; Soft Focus and Blur,
Glow, Shadow and Light; Outlines and Print, Warp and Bend, Motion and
Shake, Copies and Repeats, Generated Patterns, Depth and Volume,
Words and Numbers; and Backdrop and Utility. Every effect is data — a
definition with named parameters — and its parameters can be
keyframed like anything else. Blend modes come along for the ride,
and a standalone preview page lets you try one effect at a time.

## Presets in, presets out

Shared preset XML opens through the bundled **Preset Support** addon:
install it once and an Import preset file button appears, translating
external presets into native MotionCraft projects. The same addon
adds a Preset XML option to the export sheet, writing your project
back out as preset XML that opens again through the same path. The
core itself only ever reads and writes the native format; the addon
is the one piece that speaks the external schema. Import and export
both log each step with timing, so when something looks off you can
see exactly where it went.

## Export

- **MP4 video** rendered in the browser, with WebCodecs and FFmpeg
  WASM paths.
- **PNG image sequence** for frame-by-frame work, and the current
  frame as a single PNG.
- **Preset XML** through the Preset Support addon, as above.

## Your project file

A saved project is `project.json`: the native `motioncraft-project`
format (version 2), plain readable JSON with named layers, keyframes
in seconds, and effects referenced by semantic id. No binary blob, no
lock-in — open it in a text editor and it reads like what it is.
Projects saved by older versions still open and are stored in the
current format on the next save.

## Addons

MotionCraft grows through addons: a folder with a manifest and a
handler, installed from a zip on the home page. An addon registers
capabilities — an import button, an export option — and the interface
draws its controls from the manifest, so installing an addon adds its
button and removing it takes the button away. The bundled Preset
Support addon in `addon/preset/` is the working example. See
[`addon/README.md`](addon/README.md) to write your own.

## Get started

```sh
node services/server/server.cjs
```

Then open <http://localhost:3000/>. Create a project, or install the
bundled Preset Support addon from the home page to open a shared
preset XML file.

## Where it stands

Alpha 0.0.1 means the spine is in and the polish is coming. The
timeline, keyframes, effects catalog, camera, preset import and
export, and MP4 export all work today. What is still settling:
interface details, effect coverage, and the long tail of preset
files in the wild. Bug reports with the import or export log attached
are gold.

## How it's made

The repository is split by responsibility: `apps/web` is the editor,
`packages/engine` the runtime, `packages/effects` the WebGL effects
engine and its 196 effect definitions, `packages/format` the native
project format and easing math, `packages/ui` the interface, and
`services/server` the small dependency-free Node server. Effects and
shapes are data files, not code paths; effect thumbnails are
generated in code. [`docs/STRUCTURE.md`](docs/STRUCTURE.md) maps the
whole tree and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains
how the parts fit.

## License and credits

Copyright (c) 2026 DGXO. MotionCraft is free software licensed under the
GNU Affero General Public License, version 3 only
(**AGPL-3.0-only**); see [`LICENSE`](LICENSE) and
[`docs/LICENSE.md`](docs/LICENSE.md). The MotionCraft name and logo
are brand assets of DGXO and are not covered by the code license.
Addons made by users belong to their authors and carry their own
licensing; the addon system and the bundled Preset Support addon are
part of MotionCraft. Asset and icon attribution lives in
[`docs/ATTRIBUTION.md`](docs/ATTRIBUTION.md).
