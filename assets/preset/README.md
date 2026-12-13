# Bundled sample media

This folder holds the only sample media MotionCraft ships, and all of
it is generated in-house by `generate-sample-media.py`. No
photographs, recordings, stock assets, or other third-party media are
bundled, so nothing here carries external rights or needs separate
attribution. The generated files are distributed under the same
license terms as the rest of the repository (AGPL-3.0-only).

Contents:

- `sample-abstract-01.png` to `sample-abstract-04.png` : abstract
  gradient and ring artwork drawn pixel by pixel by the generator
  script. The the sample project uses the first two of these images.
- `Sample.mp3` : a 16 second synthesized pentatonic loop (sine tones
  and a soft pad, encoded with ffmpeg). It is the editor's default
  sample audio track.
- `TestVideo.json` : a small native sample project built from the
  generated artwork. It is kept at format version 1 on purpose so it
  also serves as the legacy migration fixture for the test suite.
- `generate-sample-media.py` : the generator. It is the source of
  truth for every file above.

Regenerate everything from the repository root:

```sh
python3 assets/preset/generate-sample-media.py
```

The server exposes this folder at `/preset/` because the editor loads
the sample images and the default audio track from there. Only the
generated files listed above are meant to live here; do not drop
external media into this folder. Add new sample media by extending
the generator script instead, so its provenance stays documented.
