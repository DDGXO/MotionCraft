# MotionCraft features

MotionCraft is alpha, version 0.0.1 (AGPL-3.0-only). What the
editor does today:

- **Projects** — create, open, rename, and store projects on the
  server in the native `motioncraft-project` v2 JSON format
  (`project.json`); each project has its own `/project/<id>` address.
  Projects saved in version 1 of the native format still open
  directly and are stored as version 2 on the next save.
- **Import and preset export** — the core opens native MotionCraft
  project files and links. External preset XML files open through
  the bundled Preset Support addon in `addon/preset/` once its zip
  is installed, and the same addon adds a Preset XML export option
  that writes a project back out as preset XML. Import and export
  log each step with timing; see `addon/README.md`.
- **Layers** — shape, text, media, audio, group, embedded scene,
  null object, camera, and drawing layers, with parenting,
  duplication, copy/paste, and multi-select.
- **Animation** — keyframes per property, timed in seconds from
  the layer start, with a curve editor, easing presets and custom
  cubic-bezier curves, bookmarks, and retiming (speed curve, freeze,
  reverse) from Layer Timing.
- **Effects** — 196 effects across 13 categories (Tone and
  Exposure; Colour Lab; Cutout, Keying and Fades; Soft Focus and
  Blur; Glow, Shadow and Light; Outlines and Print, Warp and Bend,
  Motion and Shake, Copies and Repeats, Generated Patterns, Depth
  and Volume; Words and Numbers; and Backdrop and Utility) with semantic
  names and ids (`motioncraft.effect.<slug>`), each with parameters
  that can be keyframed.
- **Shapes** — 19 parametric shapes (`motioncraft.shape.<slug>`) with editable points and
  handles, plus freehand drawing.
- **Media and audio** — image, video, and audio slots with gallery
  replacement, waveforms, gain keyframes, and volume meters.
- **Panels** — the inspector groups layer controls under Layer
  Content, Appearance, Motion, and Timing & Sound: Fill Style,
  Outline & Shadow (borders and shadows), Blend & Transparency, Point Editor,
  Shape Settings, Camera Controls, Vector Sketch, Transform,
  Audio Levels, Effects, and Layer Timing.
- **Camera** — camera layers with perspective and parallel views.
- **Export** — MP4 video export in the browser (WebCodecs and
  FFmpeg WASM paths), PNG image sequence and current-frame PNG
  export, and preset XML export through the Preset Support addon.
- **Effect preview** — a standalone preview page for trying one
  effect at a time.
