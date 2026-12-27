---
name: motioncraft
description: Drive the MotionCraft desktop motion editor from the command line. Use when asked to create or edit a MotionCraft project, add layers, effects, or keyframes, render a frame, or export video, either through the running GUI controller or headless from a scene XML file.
---

# MotionCraft CLI

MotionCraft is a desktop motion graphics editor. Its CLI lets an agent
build and edit projects without touching the mouse: every command talks
to the running editor and answers in JSON, and a headless mode renders
and exports scene files with no GUI at all.

The CLI is desktop only. There is no CLI on Android or iOS. The
v1.0.0 release also ships an unsigned iOS IPA for sideloading.

## Calling the CLI

```bash
MotionCraft cli [--port N] <command> [args] [--key value]...
MotionCraft cli headless <info|render|export> ...
MotionCraft cli help
```

On Linux with the AppImage, call the AppImage itself:

```bash
./MotionCraft-1.0.0-linux-x86_64.AppImage cli ping
```

### Windows

Run the executable directly; CLI output prints in the terminal:

```powershell
.\MotionCraft.exe cli help
.\MotionCraft.exe cli ping
```

Controller commands such as `ping` still need the GUI open first;
`help` and `headless` do not.

## Two modes

### Controller mode (GUI running)

Commands go to the open editor over loopback `127.0.0.1:47653`. Opening
the GUI starts the controller automatically. Change the port with
`--port N`, the `MOTIONCRAFT_CLI_PORT` environment variable, or the
`motioncraft.cli.port` property.

Output is always JSON. Exit code 0 means `ok:true`. If the GUI is not
open, the command fails with exit code 2 and a message like:

```
MotionCraft GUI controller unreachable on 127.0.0.1:47653... Open MotionCraft first, or use: cli headless ...
```

When you see that, either ask for the GUI to be opened or switch to
headless mode. Do not retry in a loop.

### Headless mode (no GUI)

Works directly on a scene XML file:

```bash
MotionCraft cli headless info <scene.xml>
MotionCraft cli headless render <scene.xml> <out.png> [--width W] [--height H] [--ms N]
MotionCraft cli headless export <scene.xml> <out.mp4> [--fps N] [--short-side N]
```

`render` writes one PNG frame at the given time. `export` writes an
H.264 MP4 and prints progress to stderr.

## Agent workflow

Work in this order. Read state before changing anything, verify with a
screenshot before exporting.

1. **Check the editor is alive**

   ```bash
   MotionCraft cli ping
   ```

2. **Read the current state**

   ```bash
   MotionCraft cli state
   MotionCraft cli help
   ```

   `state` returns the full editor state as JSON: project, layers,
   selection, playhead. `help` lists every command with its arguments.
   Never guess layer names or ids; read them from `state`.

3. **Create or open a project**

   ```bash
   MotionCraft cli project.new --title "Intro" --width 1920 --height 1080 --fps 30
   MotionCraft cli project.open <file>
   MotionCraft cli project.info
   MotionCraft cli project.save
   ```

4. **Add layers**

   ```bash
   MotionCraft cli layer.add text --content "Hello" --color "#ffffffff"
   MotionCraft cli layer.add shape
   MotionCraft cli layer.add null
   MotionCraft cli layer.add camera
   MotionCraft cli media.add <file>
   ```

   Layer kinds: `shape`, `text`, `null`, `camera`, `light`, `group`.
   `shapes.list` shows the parametric shapes available.

5. **Style and arrange**

   ```bash
   MotionCraft cli transform.set selected location 960 540
   MotionCraft cli transform.set selected scale 1 1
   MotionCraft cli transform.set selected rotation 0
   MotionCraft cli transform.set selected opacity 1
   MotionCraft cli fill.set selected --color "#ff3366ff"
   MotionCraft cli blend.set selected normal
   MotionCraft cli text.set selected --content "New text"
   MotionCraft cli align
   MotionCraft cli distribute
   ```

   `transform.set` covers location, scale, pivot, skew, tilt,
   rotation, and opacity. `prop.set` and `scene.attr` set individual
   properties by name; check `help` for exact keys.

6. **Add effects**

   ```bash
   MotionCraft cli effect.list blur
   MotionCraft cli effect.add <effect>
   MotionCraft cli effect.set --key <parameter> --value <value>
   ```

   Search the catalog first with `effect.list [query]`; effect names
   and parameter keys come from there, not from memory.

7. **Animate with keyframes and curves**

   ```bash
   MotionCraft cli keyframe.list
   MotionCraft cli keyframe.add
   MotionCraft cli curva.set --easing "<type> <params>"
   MotionCraft cli curva.get
   ```

   `curva.set` accepts cubic-bezier handles or an easing preset.
   Timeline control: `timeline.seek`, `timeline.play`,
   `timeline.pause`, `timeline.toggle`, `timeline.step`,
   `timeline.skip`, `timeline.bookmark`, plus `undo` and `redo`.

8. **Verify visually before exporting**

   ```bash
   MotionCraft cli preview.screenshot frame.png --ms 1000
   ```

   Look at the screenshot. If the frame is wrong, fix layers, effects,
   or keyframes and screenshot again. Never export blind.

9. **Export**

   ```bash
   MotionCraft cli export.video out.mp4 --fps 30
   MotionCraft cli export.frame frame.png
   ```

   `export.video` supports codecs h264, hevc, av1, vp9 and containers
   mp4, mov, webm, mkv. `export.frame` writes a single frame.

## Command groups

76 controller commands in total. Run `MotionCraft cli help` for the
authoritative list with arguments.

- **General:** `ping`, `help`, `state`
- **Project:** `project.new`, `project.open`, `project.info`,
  `project.save`, `project.rename`, `project.settings`
- **Timeline:** `timeline.seek`, `timeline.play`, `timeline.pause`,
  `timeline.toggle`, `timeline.bookmark`, `timeline.bookmark-clear`,
  `timeline.step`, `timeline.skip`, `undo`, `redo`
- **Layer:** `layer.add`, `layer.delete`, `layer.duplicate`,
  `layer.copy`, `layer.split`, `layer.clip`, `layer.cut`,
  `layer.paste`, `layer.rename`, `layer.move`, `layer.hide`,
  `layer.show`, `layer.lock`, `layer.select`, `layer.times`,
  `layer.trim`, `layer.flip`, `layer.attr`, `layer.label-color`,
  `layer.parent`, `shapes.list`, `select.all`, `align`, `distribute`,
  `group.make`, `group.enter`, `group.exit`, `group.ungroup`
- **Properties:** `transform.set`, `fill.set`, `blend.set`,
  `text.set`, `prop.set`, `scene.attr`
- **Effects:** `effect.list`, `effect.add`, `effect.remove`,
  `effect.duplicate`, `effect.move`, `effect.set`, `effect.hide`,
  `effect.show`, `effect.reset`, `effect.apply-children`
- **Keyframes:** `keyframe.list`, `keyframe.add`, `keyframe.remove`,
  `keyframe.move`, `keyframe.set`, `curva.set`, `curva.get`
- **Media and output:** `media.add`, `preview.screenshot`,
  `preview.quality`, `preview.mode`, `panel.open`, `export.video`,
  `export.frame`

## Current state (1.0.0)

Community works: its feed is `DDGXO/MotionCraft-Community`
with 37 items. Effect packs use `.mcfx`, community bundles and
presets use `.mcfc`, tools use `.mctool`, brushes use `.mcbrush`. Report a problem and Suggest a feature post to
`https://motioncraft.dgxohq.com/api/feedback`, which has no server
behind it yet. AI models download from the `ai-models` releases of
`DDGXO/MotionCraft`, and the update check reads the same
repository's releases.

## References

- `references/CLI.md`: complete CLI reference, every command with
  arguments, headless mode, port, JSON output, exit codes.
- `references/HELP.txt`: the built-in help text exactly as
  `MotionCraft cli help` prints it.

Read `references/CLI.md` before using a command whose arguments are
not covered above.

## Rules

- Read `state` before editing; layer names and ids come from there.
- Search `effect.list` before `effect.add`; names come from the
  catalog.
- Screenshot with `preview.screenshot` and look at it before
  `export.video`.
- Controller unreachable with exit code 2 means the GUI is closed:
  open it or use `cli headless`.
- Desktop only; no CLI on Android or iOS. On Linux AppImage, the
  binary is the AppImage file itself.
