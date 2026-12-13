# Asset and icon attribution

MotionCraft source modules, shaders, shape definitions, and
catalogs are maintained for the MotionCraft web editor project and
are covered by the project license, AGPL-3.0-only (see `LICENSE.md`).

- `assets/icons/` — 169 SVG files maintained in this repository
  (`icon-001.svg` to `icon-169.svg`): monochrome line icons (24x24,
  `currentColor` stroke), a filled brand-green add button
  (`icon-008.svg`), the MotionCraft wordmark (`icon-095.svg`,
  brand green `#2FBF71`, with `logo-light.svg` for light
  backgrounds), and the square logo mark (`icon-169.svg`). No third-party icon set is
  bundled, and there are no raster icon or thumbnail assets. The
  icons are covered by the project license; the MotionCraft name
  and logo marks are brand assets of DGXO and are not (see
  `LICENSE.md`).
- `packages/effects/data/effects/` — 196 effect XML definitions
  across 13 categories (identifiers `motioncraft.effect.<slug>`) and
  parameter metadata.
  Effect thumbnails are generated in code
  (`packages/effects/src/catalog/effects/effect-artwork.js`); no
  thumbnail image assets are bundled.
- `packages/effects/data/shapes/` — 19 parametric vector shape XML
  definitions (identifiers `motioncraft.shape.<slug>`).
- `assets/preset/` — sample media generated in-house by
  `assets/preset/generate-sample-media.py`: four abstract PNG images
  drawn pixel by pixel and `Sample.mp3`, a 16 second synthesized
  pentatonic loop. No photographs, recordings, or stock media are
  bundled; the generated files are covered by the project license.
  `TestVideo.json` in the same folder is a small native sample
  project built from that generated artwork.
- Fonts — no font files are bundled in this repository. The
  interface typefaces (Inter and Space Grotesk) and the text fonts a
  user picks for a project are loaded at runtime from Google Fonts
  and remain under their own open font licenses, per family; they
  are not covered by the MotionCraft project license.
