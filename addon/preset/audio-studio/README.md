# Audio Studio

Bundled MotionCraft addon: per-layer sound shaping for audio and
video layers, in the Audio tab.

## Controls (per layer)

- **Sound follows layer speed** - the element playback rate tracks
  the layer speed, including speed keyframe maps, on top of the
  global audio rate. Video layer sound follows the same rate as
  the picture.
- **Keep pitch when speed changes** - pitch stays put while speed
  changes, or rises and falls with the rate when off.
- **Volume** - 0 to 200 percent, multiplied with the layer gain
  channel.
- **Pitch shift** - minus 12 to plus 12 semitones, independent of
  speed, through MotionCraft's own granular pitch shifter
  AudioWorklet. It adds roughly half a 46 ms window of latency
  while active and is bypassed at 0 semitones.
- **Echo** - mix, time, and feedback of a feedback delay.
- **Low-pass filter** - 120 Hz to 20 kHz biquad; 20 kHz is off.

Settings are stored per layer in project addon metadata
(`addons["audio-studio"]`) and roundtrip through native project
save and reopen. They are not written into preset XML exports.

Export applies volume, pitch shift, echo, low-pass, and the
speed-follow choice in the offline mix. Pitch preservation is a
preview feature: exported buffer sources pitch-follow their rate,
as the export log already notes.

## Addon system

Manifest `schemaVersion` 1, permissions `contributions` and
`storage`, one panel contribution (`audio-studio-panel`) in the
`editor/audio` slot. The panel only appears while the addon is
installed, its permissions are approved, and it is enabled;
disabling it hides the panel and returns playback to neutral
settings. Panel defaults are kept in the per-addon storage quota.

The panel UI and Web Audio chains are hosted by the core as a
minimal integration (`packages/engine/src/core/audio-studio/`),
following the audio-easing precedent, because contributions are
declarative placements. The settings model is shared from
`packages/format/src/core/scene/audio-studio.js`.

This is MotionCraft's own implementation. The control list is
standard audio editor vocabulary; no third-party addon code or
text is used.

## License

Part of MotionCraft, AGPL-3.0-only; see `../../LICENSE`.
