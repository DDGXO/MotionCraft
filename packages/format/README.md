# @motioncraft/format

Native MotionCraft project format, easing, and geometry helpers.

## Native project document

Projects are stored as versioned JSON (`project.json`):

```json
{
  "format": "motioncraft-project",
  "version": 2,
  "title": "Untitled",
  "canvas": {
    "width": 1080,
    "height": 1920,
    "outputWidth": 1080,
    "outputHeight": 1920,
    "background": [0, 0, 0, 1]
  },
  "timeline": { "durationMs": 10000, "framesPerSecond": 30, "bookmarks": [] },
  "media": [
    { "uri": "motioncraft-media:photo.png", "mimeType": "image/png",
      "fileName": "photo.png", "title": "photo.png", "durationMs": 0,
      "width": 0, "height": 0, "orientation": 0 }
  ],
  "audio": [],
  "layers": []
}
```

Each layer has a `kind` (`shape`, `text`, `group`, `composition`, `null`,
`camera`, `audio`, `drawing`), timing (`startMs`, `endMs`, `trimStartMs`,
`trimEndMs`, `parentId`),
`fill`, `shape` (native shape id such as `motioncraft.shape.rectangle`), `text`,
`transform` channels, `gain`, `camera`, `border`, `shadow`, `path`,
`pathStroke`, `strokes`, attached `effects` (semantic native ids such as
`motioncraft.effect.gaussian-blur` with label-synced property keys), nested `children`
(groups) and a nested `composition` document. An animated channel is
`{ "value": [...], "keyframes": [{ "time": 0.5, "value": [...], "easing": "bezier 0.42 0 0.58 1" }] }`
with keyframe `time` in seconds relative to the layer start (version 1
documents stored it normalized to the layer span and are converted on
load). Native easing names:
`bezier`, `spring`, `spring-reverse`, `cycle`, `bounce`, `steps`,
`spring-steps`, `noise`, `linear`.

Conversion between the document and the editor runtime scene lives in
`src/core/native/native-project.js` (`sceneToNativeProject`,
`sceneFromNativeProject`, `blankNativeProject`). The runtime scene uses
the same vocabulary as the document: layer tags are the layer kinds,
timing is `startMs`/`endMs`/`trimStartMs`/`trimEndMs`, fill is
`fillKind`/`fillImageRef`/`fillVideoRef`, the scene carries
`backgroundColor`, `durationMs`, and `outputWidth`/`outputHeight`, and
an animated channel is `{ value, keyframes: [{ timeSec, value, easing,
easingCurve }] }`. Documents and runtime snapshots written with the
older field names (`embedScene`/`nullobj` tags, `startTime`/`endTime`/
`inTime`/`outTime`, `fillType`/`fillImage`/`fillVideo`, `bgcolor`,
`totalTime`, `exportWidth`/`exportHeight`, channel `kfs` with
`{ t, v, e }` frames) are migrated on load by `migrateRuntimeScene`
and saved with the current names.

## External presets

The core knows nothing about external preset schemas: it only opens
native documents. External preset files are translated by the bundled
Preset Support addon in `addon/preset/preset-support` (also installed
under `addon/installed/preset-support`), which returns a native
document through the generic addon import contract in
`src/core/native/addon-import-client.js`. Projects saved before the
native format open through that addon and are stored natively on the
next save.
