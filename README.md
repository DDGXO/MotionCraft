> **Penarikan aplikasi karena bug critical.**
> Aplikasi MotionCraft sedang ditarik dari peredaran karena bug critical. Rilis di repo ini dihapus sampai perbaikan selesai.

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="assets/icons/icon-095.svg"><img src="assets/icons/logo-light.svg" alt="MotionCraft" width="280"></picture>
</p>

<h1 align="center">MotionCraft</h1>

<p align="center"><strong>Make motion graphics on your desktop, layer by layer.</strong></p>

MotionCraft is a desktop motion editor for building animated scenes
layer by layer: shapes, text, media, and a camera on a timeline, with
keyframes, effects, and speed curves shaping how everything moves.
Import a preset, make it yours, and export the finished video, all
from one native app on your own machine.

<p align="center">
  <img src="https://img.shields.io/badge/status-early%20release-2FBF71" alt="Status: early release">
</p>


<p align="center">
  <img src="assets/screenshots/editor.png" alt="MotionCraft editor" width="900">
</p>

<p align="center">
  <img src="assets/screenshots/layer-panel.png" alt="Layer panel" width="220">
  <img src="assets/screenshots/objects.png" alt="Objects and assets" width="220">
  <img src="assets/screenshots/shapes.png" alt="Shapes" width="220">
  <img src="assets/screenshots/effect.png" alt="Effect parameters" width="220">
</p>

<p align="center">
  <img src="assets/screenshots/timeline.png" alt="Timeline" width="900">
</p>

## Download

Grab the latest build from the
[Releases page](https://github.com/DDGXO/MotionCraft/releases).
Download it, run it, start animating. No account, no server, nothing
to install first.

## Project status

MotionCraft is in early release. The editor already does real work
end to end: build a scene, animate it, export it. It is still young,
so expect rough edges, expect things to move, and keep your own
copies of anything precious.

## What it is

A full motion editor that runs natively on your desktop. The preview
sits on top, the layer timeline below it, and the inspector panels
beside them, the layout your hands already know. Projects live on
your own machine and open straight from your files.

## Editing

- **Timeline like you know it:** layers stacked on a timeline with a
  playhead, trimming, bookmarks, and retiming.
- **Keyframes with real curves:** animate per property, pick an
  easing preset or draw your own curve in the curve editor.
- **Layers for everything:** shape, text, media, audio, group, null
  object, camera, and drawing layers, with parenting, duplication,
  copy and paste, and multi-select.
- **Shapes that stay editable:** parametric shapes with editable
  points and handles, plus freehand drawing when a shape is not what
  you need.
- **Text that behaves:** text layers you can style and animate like
  any other layer.
- **A camera in the scene:** add a camera layer and move through the
  scene instead of moving every layer by hand.
- **Speed curves:** shape how a layer plays through its own time:
  speed up, slow down, freeze, or reverse.

## Effects

The catalog ships **253 effects**, each with named parameters you
can keyframe like anything else. Blend modes come along for the
ride.

## Presets in, presets out

Shared preset XML opens directly in the editor, translating external
presets into native MotionCraft projects. Your project can also be
written back out as preset XML that opens again through the same
path.

## Export

- **MP4 video** rendered on your machine.
- **PNG image sequence** for frame-by-frame work, and the current
  frame as a single PNG.
- **Preset XML** for sharing your project as a preset.

## Your project file

Projects save as `.mcproj`, MotionCraft's own bundle format. Your
work stays in your files, on your disk, under your control.


## CLI and Skills

MotionCraft ships with a command line interface. The CLI talks to the
running desktop editor over a local controller and answers in JSON, so
scripts and AI agents can build a project layer by layer: create or
open a project, add layers, effects, and keyframes, shape speed
curves, verify a frame with a screenshot, and export video. A headless
mode renders and exports scene XML files with no GUI at all.

```bash
MotionCraft cli ping
MotionCraft cli project.new --title "Intro" --width 1920 --height 1080 --fps 30
MotionCraft cli layer.add text --content "Hello" --color "#ffffffff"
MotionCraft cli effect.list blur
MotionCraft cli preview.screenshot frame.png --ms 1000
MotionCraft cli export.video out.mp4 --fps 30
MotionCraft cli headless render scene.xml frame.png --ms 1000
MotionCraft cli headless export scene.xml out.mp4
```

The full command reference, all 76 controller commands plus the
headless mode, lives in [docs/CLI.md](docs/CLI.md).

For AI agents, this repository also ships a ready-made skill in
[skills/motioncraft](skills/motioncraft): `SKILL.md` teaches the agent
the workflow, and `references/` carries the complete CLI reference and
the built-in help text. Copy the folder into your agent's skills
directory and it can drive MotionCraft on its own.

## Where it stands

The spine is in and the polish is coming. The timeline, keyframes,
effects catalog, camera, preset import and export, and video export
all work today. What is still settling: interface details, effect
coverage, and the long tail of preset files in the wild.

## License

The MotionCraft name, logo, icons, and other visual assets in this
repository are proprietary. See [LICENSE-ASSETS](LICENSE-ASSETS).
