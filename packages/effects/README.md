# @motioncraft/effects

WebGL effect engine, shaders, scripts, catalog, and effect/shape XML data.

## Definition format

Effect definitions live in `data/effects/<slug>.xml` with semantic
identifiers `motioncraft.effect.<slug>` (for example
`soft-gaussian-blur.xml`, `motioncraft.effect.soft-gaussian-blur`); shapes live
in `data/shapes/<slug>.xml` with identifiers
`motioncraft.shape.<slug>`. File names and ids come from each
definition's own MotionCraft title.

A definition root is `effectDefinition` or `shapeDefinition`. Settings
are declared inside `settings` with control kinds `numeric`, `range`,
`toggle`, `color`, `vector2`, `vector3`, `choice` (with `option`
children), `media`, `rotation`, and `color-wheel`. Setting attributes use `key`, `label`, `value`,
`minimum`, `maximum`, `increment`, `marks` (shapes), `valueKind`,
`initiallyEnabled`, and `activates`. Shape drag points are `anchor`
elements. Render steps are `renderPasses`/`renderPass`, shader code is
`program`, and script code is `behavior`.

Scripts define `evaluateFrame(frame, layer, settings)` for effects and
`buildOutline(settings)` / `buildAnchors(settings)` for shapes. The
host object passed to effect scripts is `motioncraftScript`.

Shader code uses the descriptive uniforms and helpers declared in
`src/shader/shader-types.js` and `src/shader/shader-preamble.js`
(for example `layerSizePixels`, `screenUv`, `layerUv`, `passNumber`,
`timeSeconds`, and `sampleTexture`). A media setting named `sourceLayer`
is sampled as `sampleTexture(sourceLayer.image, screenUv)` and its size
is `sourceLayer.dimensions`. Parameter keys are short camelCase names for their labels.

Catalog data (`effects-catalog.json`, `effect-index.json`,
`shape-catalog.json`, `shape-index.json`, `effect-categories.json`)
uses the same identifiers and file names. Catalog settings use `key`,
`kind`, `valueKind`, `label`, `value`, `minimum`, `maximum`,
`increment`, `percentage`, `degrees`, and `options` where applicable.
Effect thumbnails and category icons are drawn in code by
`src/catalog/effects/effect-artwork.js`: a seeded generative pattern
per effect with an original SVG motif for its category. No thumbnail
image assets are bundled.
Colours in definition and catalog data are `#RRGGBB`, or `#RRGGBBAA`
when alpha is not opaque.
