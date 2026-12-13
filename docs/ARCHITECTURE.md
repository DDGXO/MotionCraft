# MotionCraft architecture

MotionCraft is a web-based motion editor (alpha, version 0.0.1,
AGPL-3.0-only). The editor runs in the
browser with WebGL rendering and in-browser video export; a small
Node server serves the application, stores user projects, and hosts
the addon system.

## Parts

- **Web editor** (`apps/web/`, `packages/ui/`) — home screen with the
  project list, the editor shell (stage, timeline, panels for
  project, media, audio, layers, and export), inspector, curve
  editor, drawing and shape tools. The inspector groups layer
  controls under Layer Content, Appearance, Motion, and Timing &
  Sound, with Fill Style,
  Outline & Shadow, Blend & Transparency, Point Editor,
  Shape Settings, Camera Controls, Vector Sketch, Transform,
  Audio Levels, Effects, and Layer Timing panels. The interface is
  dark with the MotionCraft green (`#2FBF71`) as the brand accent.
- **Engine** (`packages/engine/`) — runtime state, playback, media
  and audio synchronization, layer operations, project save/load,
  and export orchestration (WebCodecs and FFmpeg WASM).
- **Effects** (`packages/effects/`) — a WebGL render engine that
  draws layers, applies effect chains as shader passes, and
  composites blend modes. Effects are data: 196 semantic definitions
  across 13 categories,
  `data/effects/<slug>.xml` (ids `motioncraft.effect.<slug>`) with GLSL
  shaders or `evaluateFrame` scripts, loaded from the catalog at
  runtime. Shapes are 19 definitions `data/shapes/<slug>.xml` (ids
  `motioncraft.shape.<slug>`), parametric definitions with
  `buildOutline(settings)` / `buildAnchors(settings)` scripts.
- **Format** (`packages/format/`) — the native project format:
  readable JSON with `format: "motioncraft-project"`, `version: 2`,
  stored as `project.json` (version 1 documents still load, with
  keyframe times converted to seconds). Layers, keyframes timed in
  seconds from the layer start with native easing names,
  effect/shape references by semantic id, and media slots using
  `motioncraft-media:` URIs. The core only opens native documents;
  external presets are translated by the bundled Preset Support addon in
  `addon/preset/`, the only code that understands external schemas.
  Easing and geometry math live here, below the engine.
- **Server** (`services/server/`) — dependency-free Node. It serves
  the application files, stores projects under `data/storage/`,
  fetches native projects from links (direct URLs, Google Drive
  files, local `/project/<id>` links), hands external preset content
  to the installed support addon for import, asks it to write preset
  XML back out on export, and runs the addon system.
- **Addons** (`addon/`) — extensions installed from zip, including
  the bundled Preset Support addon in `addon/preset/`. An addon registers
  capabilities in a manifest; the interface draws its import and
  export controls from that manifest, so installing an addon adds
  its buttons and removing it takes them away. The bundled Preset
  Support addon registers both: preset XML import and preset XML
  export.

## Data flow

Importing an external preset XML file passes it through the
installed bundled support addon, which returns a native document;
native projects load directly. Exporting preset XML runs the same
addon in reverse, writing the native document back out as XML.
The engine registers media slots and builds the layer tree from the native document. Each frame, the
engine evaluates layer transforms and keyframes, then the effects
engine draws the layer stack to the stage canvas. Saving writes the
native `project.json` in user storage (replacing any older project
file); exporting renders frames through the same path into an MP4
video file in the browser. Import and export log each step with
timing (`[IMPORT]` / `[EXPORT]`).
