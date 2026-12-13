# Audio Easing (bundled addon)

An audio envelope drives the interpolation progress between two
existing keyframes of one layer property. No keyframes are added, and
the values at both interval ends stay exactly the keyframe values.
Removing a binding restores the plain easing curve exactly.

This is MotionCraft's own implementation of the concept: project
audio is decoded with Web Audio (decode only, never played for the
analysis), and the envelope is computed by our own RMS + FFT code.

## How to use

1. Open a project that has audio and a layer property with at least
   two keyframes (for example Position).
2. Go to the **Audio** tab and press **Open Audio Easing** in the
   Audio Easing card.
3. Pick the **Audio source** (scene audio, an audio layer, an
   uploaded file, or pick a file to analyze).
4. Pick a **Band**: Full (RMS), Low 20-250 Hz, Mid 250-4000 Hz, or
   High 4000-16000 Hz.
5. Press **Analyze audio**. The envelope appears on the canvas; the
   green shade marks the source range the selected interval reads.
6. Pick **Layer**, **Property**, and **Keyframe interval**, set
   **Mode** and **Strength**, then press **Apply to interval**
   (applying analyzes first if the envelope is missing).
7. Scrub the playhead through the interval: loud passages move the
   interpolation faster in Cumulative mode. **Remove** in the
   Bindings list detaches the envelope again.

Modes:

- **Cumulative** (default): progress is the elapsed share of the
  envelope integral inside the interval. Monotonic, exact 0 and 1 at
  the ends, loud parts move faster.
- **Follow level**: progress follows the normalized envelope level
  inside the interval and may move backwards. The exact ends still
  return the keyframe values.

Strength mixes the driven progress with plain linear progress
(100% = fully driven).

## Data model

The envelope and bindings live in project addon metadata, so they
save and reopen with the native project document:

```json
{
  "addons": {
    "audio-easing": {
      "version": 1,
      "analyses": [{
        "id": "analysis-...",
        "name": "song.mp3",
        "sourceRef": "motioncraft-media:song.mp3",
        "sampleRate": 44100,
        "hopSec": 0.01,
        "durationSec": 182.4,
        "bands": { "full": [], "low": [], "mid": [], "high": [] }
      }],
      "bindings": [{
        "id": "binding-...",
        "analysisId": "analysis-...",
        "band": "low",
        "mode": "cumulative",
        "strength": 1,
        "layerId": "...",
        "channelPath": "transform.location",
        "startSec": 0,
        "endSec": 2,
        "sourceOffsetSec": 1.0,
        "rate": 1
      }]
    }
  }
}
```

Envelope resolution is one value per 10ms hop. `startSec`/`endSec`
are layer-relative keyframe seconds; `sourceOffsetSec` and `rate`
map channel time to audio source time
(`sourceSec = sourceOffsetSec + channelTimeSec * rate`) as captured
when the binding was applied, including audio trim and layer start
offsets. Moving a keyframe detaches the binding (the interval no
longer matches) instead of silently retiming it; re-apply to bind
the new interval.

Bindable properties: Position, Scale, Rotation, Opacity, Pivot,
Skew, Size, and Gain, on top-level and group-child layers.
Effect parameters, shape properties, and layers inside composition
scenes are not offered yet; composition scenes resolve their own
stored bindings when converted.

## Where the code lives

`manifest.json` is a schemaVersion 1 manifest: it declares one
panel contribution (`audio-easing-panel`, slot `editor/audio`) and
asks only for the `contributions` permission. The envelope lives in
project addon metadata, not per-addon storage, so no `storage`
permission is declared, and it deliberately declares no
import/export capabilities, which the client reserves for preset
translation. Zip this folder and install it from the home page,
then approve the `contributions` permission. Contributions are
declarative placements, so the panel UI and channel evaluation
still live in the core as a minimal integration:

- `packages/engine/src/core/audio-easing/runtime-audio-easing.js` -
  Audio pane card, dialog, Web Audio decode, apply/remove, logs.
- `packages/format/src/core/scene/audio-easing.js` - pure envelope
  analysis (RMS + FFT bands), progress preparation, binding
  resolution onto channels.
- `packages/format/src/core/scene/scene-channels.js` - one blend
  hook in channel evaluation.
- `packages/format/src/core/native/native-project.js` - `addons`
  metadata roundtrip and binding resolution on load.
- `packages/engine/src/core/state/engine-runtime.js` - boot entry.

`handler.cjs` exposes the same pure analysis for node-side tooling
and tests (`analyzeSamples`, `describe`). Its `activate(api)`
registers the panel contribution through the activation API when
the host has not already registered the manifest contribution, and
cleans up through `api.onDispose` / `deactivate()`.

## Tests

```sh
node --test addon/preset/audio-easing/test/
node --test packages/format/test/audio-easing.test.mjs
```

The numeric tests use synthetic signals: FFT peak placement, band
separation between a 100 Hz and an 8 kHz tone, exact 0/1 progress at
interval ends, mid-interval progress following a quiet-then-loud
envelope, removal restoring linear easing exactly, and metadata
roundtrip through the native document.
