# MotionCraft structure

The repository root is only an entrance: a README, a workspace
`package.json`, the `LICENSE` file, a `.gitignore`, and one folder per responsibility.

## Layout

- `apps/web/` — the web editor: `index.html`, `preview.html`,
  `partials/` (panel and dialog markup), and the entry modules
  `src/main.js` and `src/preview-main.js`.
- `packages/engine/` — the core runtime: state, media, audio,
  controls, layers, project handling, rendering orchestration,
  export, and the FFmpeg export pipeline under `src/io/ffmpeg/`.
- `packages/effects/` — the effects engine under `src/` (WebGL
  compositor, layer drawing, passes, programs, shader compiler,
  script runner, preview renderer, XML parser, catalogs) and the
  effect data under `data/`: 196 semantic definitions across 13
  categories `effects/<slug>.xml` (ids
  `motioncraft.effect.<slug>`), 19 shape
  definitions `shapes/<slug>.xml` (ids `motioncraft.shape.<slug>`),
  and the catalog JSON files.
- `packages/format/` — the native project format
  (`motioncraft-project` version 2 JSON, stored as `project.json`;
  version 1 documents still load),
  the generic addon import contract, easing curves, and geometry
  math. External preset schemas live only in the bundled Preset
  Support addon under `addon/preset/`.
- `packages/ui/` — the editor interface: desktop, mobile, inspector,
  editor tools, screens, shared helpers, and styles.
- `services/server/` — the main server. `server.cjs` is a thin
  facade; the work is split per responsibility in `src/` (`config`,
  `routes`, `project`, `storage`, `link`, `addon`, `cookie`,
  `helpers`).
- `addon/` — the addon system. `addon/README.md` documents the zip
  format and manifest; the bundled Preset Support addon lives under
  `addon/preset/`; addons a user installs are stored in
  `addon/installed/` (created at runtime, gitignored, not part of
  the repository).
- `assets/` — interface icons (`assets/icons/`, SVG, including the
  MotionCraft logo) and generated sample media (`assets/preset/`).
  Effect thumbnails are generated in code, not stored as assets.
- `data/storage/` — user projects on disk (created at runtime, gitignored, not part of the repository), each stored as native `project.json` plus its media files.
- `docs/` — public documentation.
- `tests/` — boot checks.

## Rules of the layout

- One folder, one responsibility. Code, effect data, assets, user
  data, and documentation do not mix in one folder.
- Each package and service has its own `package.json` and README.
- The server maps the editor's URLs (`/src/...`, `/effects/...`,
  `/icons/...`, catalog JSON) onto the package locations, so the
  physical layout can move without changing the editor.
- Nothing outside an addon knows how that addon works. The main
  codebase only reads addon manifests and calls the registered
  handler.
