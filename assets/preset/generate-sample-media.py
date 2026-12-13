#!/usr/bin/env python3
"""Generate the bundled MotionCraft sample media from scratch.

Everything in this folder is produced by this script: abstract PNG
artwork drawn pixel by pixel, a synthesized sample tone sequence, and
a small native sample project. No photographs, recordings, or other
third-party media are used, so the output carries no external rights.

Run from the repository root:

    python3 assets/preset/generate-sample-media.py

The MP3 encode step uses ffmpeg when it is available. Without ffmpeg
the script leaves Sample.wav next to this file instead.
"""

import json
import math
import shutil
import struct
import subprocess
import wave
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
WIDTH, HEIGHT = 720, 960

# Each palette is (top color, bottom color, accent color, ring color).
PALETTES = [
    ((16, 42, 67), (47, 191, 113), (240, 248, 255), (255, 209, 102)),
    ((43, 16, 85), (214, 64, 128), (255, 240, 246), (94, 234, 212)),
    ((12, 24, 38), (37, 99, 235), (219, 234, 254), (251, 146, 60)),
    ((38, 20, 8), (234, 88, 12), (255, 247, 237), (45, 212, 191)),
]


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def render_png(index, palette):
    top, bottom, accent, ring = palette
    cx, cy = WIDTH * (0.32 + 0.12 * index), HEIGHT * 0.38
    rows = []
    for y in range(HEIGHT):
        row = bytearray()
        base = mix(top, bottom, y / (HEIGHT - 1))
        for x in range(WIDTH):
            r, g, b = base
            # Diagonal light band.
            band = abs((x + y * 0.6) - WIDTH * (0.55 + 0.08 * index))
            if band < 90:
                r, g, b = mix((r, g, b), accent, 0.35 * (1 - band / 90))
            # Concentric rings around an off-center focal point.
            dist = math.hypot(x - cx, y - cy)
            if int(dist // 46) % 2 == 0 and dist < 330:
                r, g, b = mix((r, g, b), ring, 0.28)
            if dist < 74:
                r, g, b = mix((r, g, b), accent, 0.85)
            # Ground shadow ellipse near the bottom edge.
            shadow = ((x - WIDTH / 2) / 260) ** 2 + ((y - HEIGHT * 0.88) / 52) ** 2
            if shadow < 1:
                r, g, b = mix((r, g, b), (0, 0, 0), 0.35 * (1 - shadow))
            row += bytes((r, g, b))
        rows.append(b"\x00" + bytes(row))
    raw = b"".join(rows)

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(
            ">I", zlib.crc32(body) & 0xFFFFFFFF
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    name = f"sample-abstract-{index + 1:02d}.png"
    (HERE / name).write_bytes(png)
    return name


def render_sample_audio():
    """Synthesize a gentle 16 second pentatonic loop as stereo PCM."""
    rate = 44100
    seconds = 16
    notes = [261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 293.66, 392.00]
    frames = bytearray()
    for n in range(rate * seconds):
        t = n / rate
        step = int(t * 2) % len(notes)
        local = (t * 2) % 1.0
        freq = notes[step]
        envelope = math.sin(math.pi * min(local, 1.0)) ** 1.5
        pad = 0.16 * math.sin(2 * math.pi * 130.81 * t)
        pad += 0.10 * math.sin(2 * math.pi * 196.00 * t)
        tone = 0.42 * math.sin(2 * math.pi * freq * t)
        tone += 0.14 * math.sin(2 * math.pi * freq * 2 * t)
        fade = min(1.0, t / 0.4, (seconds - t) / 0.8)
        left = max(-1.0, min(1.0, (pad + tone * envelope) * fade))
        right = max(-1.0, min(1.0, (pad + tone * envelope * 0.92) * fade))
        frames += struct.pack("<hh", round(left * 32767), round(right * 32767))
    wav_path = HERE / "Sample.wav"
    with wave.open(str(wav_path), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(bytes(frames))
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ffmpeg not found; left Sample.wav unencoded")
        return "Sample.wav"
    subprocess.run(
        [
            ffmpeg, "-y", "-v", "error", "-i", str(wav_path),
            "-codec:a", "libmp3lame", "-b:a", "128k",
            "-metadata", "title=MotionCraft Sample (synthesized)",
            "-metadata", "artist=MotionCraft",
            str(HERE / "Sample.mp3"),
        ],
        check=True,
    )
    wav_path.unlink()
    return "Sample.mp3"


def layer(layer_id, name, image_uri, y, height):
    return {
        "id": layer_id,
        "kind": "shape",
        "name": name,
        "startMs": 0,
        "endMs": 16000,
        "trimStartMs": 0,
        "trimEndMs": 16000,
        "parentId": "",
        "hidden": False,
        "blendMode": "normal",
        "speed": 1,
        "source": "",
        "fill": {
            "mode": "media",
            "image": image_uri,
            "video": "",
            "mediaScale": "fill",
            "color": [1, 1, 1, 1],
        },
        "shape": {
            "type": "motioncraft.shape.rectangle",
            "cornerRadius": 0,
            "size": {"value": [720, height]},
            "properties": {
                "dimensions": {
                    "type": "vec2",
                    "channel": {"value": [720, height]},
                }
            },
        },
        "text": {
            "content": "",
            "font": "",
            "size": 18,
            "align": "center",
            "wrapWidth": 0,
            "letterSpacing": 0,
            "lineSpacing": 1,
        },
        "transform": {
            "position": {"value": [360, y, 0]},
            "scale": {"value": [1, 1]},
            "rotation": {"value": [0]},
            "opacity": {"value": [1]},
            "pivot": {"value": [0, 0]},
            "skew": {"value": [0, 0]},
        },
        "gain": {"value": [1]},
        "camera": {"type": "perspective", "fieldOfView": 0},
        "strokes": [],
        "effects": [],
        "children": [],
    }


def render_sample_project(image_names):
    # Version 1 on purpose: the bundled sample doubles as the legacy
    # migration fixture, so media durations are microseconds here and
    # loading converts them to milliseconds.
    document = {
        "format": "motioncraft-project",
        "version": 1,
        "title": "Sample Project",
        "canvas": {
            "width": 720,
            "height": 1280,
            "exportWidth": 720,
            "exportHeight": 1280,
            "background": [0, 0, 0, 1],
        },
        "timeline": {"durationMs": 16000, "framesPerSecond": 30, "bookmarks": []},
        "media": [
            {
                "uri": f"motioncraft-media:{name}",
                "mimeType": "image/png",
                "fileName": name,
                "title": name,
                "durationMs": 16000000,
                "width": WIDTH,
                "height": HEIGHT,
                "orientation": 0,
            }
            for name in image_names[:2]
        ],
        "audio": [],
        "layers": [
            layer("sample-layer-1", "Sample artwork 1",
                  f"motioncraft-media:{image_names[0]}", 320, 640),
            layer("sample-layer-2", "Sample artwork 2",
                  f"motioncraft-media:{image_names[1]}", 960, 640),
        ],
    }
    (HERE / "TestVideo.json").write_text(
        json.dumps(document, indent=2) + "\n", encoding="utf-8"
    )


def main():
    image_names = [render_png(i, palette) for i, palette in enumerate(PALETTES)]
    audio_name = render_sample_audio()
    render_sample_project(image_names)
    print("generated:", ", ".join(image_names + [audio_name, "TestVideo.json"]))


if __name__ == "__main__":
    main()
