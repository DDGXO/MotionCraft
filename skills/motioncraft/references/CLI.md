# MotionCraft CLI Reference

Complete reference for the MotionCraft desktop command line interface:
76 controller commands plus the headless mode. The CLI is desktop only;
there is no CLI on Android.

## Invocation

```bash
MotionCraft cli [--port N] <command> [args] [--key value]...
MotionCraft cli headless <info|render|export> ...
MotionCraft cli help
```

On Linux with the AppImage, the binary is the AppImage itself:

```bash
./MotionCraft-1.0.0-linux-x86_64.AppImage cli ping
```

Options are `--key value` pairs. A `--key` with no following value is a
flag. Positional arguments come before or between options.

### Windows (temporary, until the launcher is fixed)

For now, until the launcher is fixed, `MotionCraft.exe` is a GUI
executable and shows no CLI output in the terminal: running
`.\MotionCraft.exe cli help` in PowerShell prints nothing, the prompt
returns immediately, and a plain `> help.txt` redirect stays empty.
Force a wait and redirect the output handle to a file with
`Start-Process`, then read the file:

```powershell
Start-Process .\MotionCraft.exe -ArgumentList 'cli','help' -Wait -RedirectStandardOutput help.txt; cat help.txt
Start-Process .\MotionCraft.exe -ArgumentList 'cli','ping' -Wait -RedirectStandardOutput out.txt; cat out.txt
```

Every CLI command on Windows goes through this pattern for now:
`-ArgumentList 'cli','<command>',...`, `-Wait`,
`-RedirectStandardOutput <file>`, then read that file. Add
`-RedirectStandardError err.txt` when a command prints progress or
errors to stderr. Controller commands such as `ping` still need the
GUI open first; `help` and `headless` do not.

## Controller mode

Opening the GUI starts a controller server on loopback
`127.0.0.1:47653`. CLI commands connect to it, run against the open
editor, and print the result. The same history, selection, and project
as the GUI are used, so edits made by CLI are visible in the window
immediately and can be undone there.

Port selection, first match wins:

1. `--port N` on the command line
2. `motioncraft.cli.port` system property
3. `MOTIONCRAFT_CLI_PORT` environment variable
4. Default `47653`

## Output and exit codes

Every controller and headless command prints JSON (pretty-printed,
2-space indent) to stdout:

```json
{
  "ok": true,
  "result": { }
}
```

Failures print `{"ok": false, "error": "..."}`. Long operations print
`progress N%` lines to stderr while they run.

| Exit code | Meaning |
|---|---|
| 0 | Success, `ok:true` (or help printed) |
| 1 | Command failed, bad arguments, or unknown command |
| 2 | GUI controller unreachable: the editor is not open |

Exit code 2 comes with a message like:

```
MotionCraft GUI controller unreachable on 127.0.0.1:47653 (...). Open MotionCraft first, or use: cli headless ...
```

Open MotionCraft, or use headless mode. Do not retry in a loop.

## Layer references

Where a command takes `<layer>`, the reference can be:

- `selected` for the currently selected layer
- the numeric layer id from `state`
- the layer label, when exactly one layer has that label

Ambiguous labels fail; use the numeric id. Commands documented with
`[layer]` default to the selected layer.

## Property references

Keyframe and property commands take a `<property>` reference:

- `location`, `scale`, `rotation`, `opacity`, `pivot`, `skew`, `tilt`
- `fillColor`
- `effect:<index>:<param>` for an effect parameter
- `prop:<name>` for a shape property
- `child:<name>` for a child property

## Headless mode

Headless mode needs no GUI. It reads a scene XML file directly.

```bash
MotionCraft cli headless info <scene.xml>
MotionCraft cli headless render <scene.xml> <out.png> [--width W] [--height H] [--ms N]
MotionCraft cli headless export <scene.xml> <out.mp4> [--fps N] [--short-side N]
```

- `info` prints the scene summary as JSON: size, fps, duration, layers.
- `render` writes one PNG frame. Width and height default to the scene
  size, `--ms` defaults to 0. The result JSON carries `path`, `width`,
  `height`, `timeMs`, and `bytes`.
- `export` writes an H.264 MP4. `--fps` defaults to the scene fps,
  `--short-side` defaults to the smaller scene side. Progress prints
  to stderr. The result JSON carries `path`, `bytes`, `fps`, and
  `durationMs`.

Unknown headless commands and missing files fail with exit code 1 and
an `ok:false` JSON error.

## Commands

All 76 controller commands, grouped. Syntax and descriptions are the
built-in help text; `MotionCraft cli help` prints the same list, and
`HELP.txt` in this package is a saved copy.


### General

| Command | Does |
|---|---|
| `ping` | check the GUI controller is alive |
| `help` | list commands |
| `state` | full editor state as JSON |

```bash
MotionCraft cli ping
MotionCraft cli state
MotionCraft cli help
```

### Project

| Command | Does |
|---|---|
| `project.new [--title T] [--width W] [--height H] [--fps N] [--bg #aarrggbb]` | create and open a project in the GUI |
| `project.open <file.xml|file.absproj|...>` | import/open a project file in the GUI |
| `project.info` | open project summary |
| `project.save [--path file.xml]` | flush the GUI saver; optionally also write scene XML |
| `project.rename <title...>` | rename the project |
| `project.settings [--width W] [--height H] [--fps N] [--bg #aarrggbb]` | change resolution/fps/background |

```bash
MotionCraft cli project.new --title "Intro" --width 1920 --height 1080 --fps 30
MotionCraft cli project.open scene.xml
MotionCraft cli project.save --path scene.xml
```

### Timeline and history

| Command | Does |
|---|---|
| `timeline.seek (--frame N | --ms N)` | move the playhead |
| `timeline.play` | start playback |
| `timeline.pause` | pause playback |
| `timeline.toggle` | toggle playback |
| `timeline.bookmark` | toggle a bookmark at the playhead |
| `undo` | undo one edit (same history as GUI) |
| `redo` | redo one edit |
| `timeline.step <frames>` | step playhead by frames |
| `timeline.skip [forward|back]` | skip to next/previous stop |
| `timeline.bookmark-clear` | remove all bookmarks |

```bash
MotionCraft cli timeline.seek --ms 1000
MotionCraft cli timeline.play
MotionCraft cli timeline.bookmark
MotionCraft cli undo
```

### Layers

| Command | Does |
|---|---|
| `shapes.list` | list shape catalog |
| `layer.add shape <id|name> [--label L] [--color #aarrggbb]` | add a shape layer |
| `layer.add text [--content T] [--label L] [--color #aarrggbb]` | add a text layer |
| `layer.add null|camera|light|group [--label L]` | add a structure layer |
| `layer.delete|duplicate|copy|split|clip [layer]` | act on a layer (default: selected) |
| `layer.paste` | paste copied layers |
| `layer.rename <layer> <label...>` | rename a layer |
| `layer.move <layer> <index>` | reorder a layer |
| `layer.hide|show <layer>` | toggle layer visibility |
| `layer.lock <layer> [all|timing|off]` | lock/unlock a layer |
| `layer.select <layer...> | none` | select one or many layers |
| `layer.times <layer> [--start ms] [--end ms]` | set layer start/end |
| `layer.trim [layer] [--edge start|end]` | trim layer to playhead |
| `layer.flip [layer] [--axis horizontal|vertical]` | flip a layer |
| `layer.attr <layer> <attr> [value]` | set/remove a raw layer attribute |
| `group.make <layer...> [--label L]` | group layers |
| `group.enter <group>` | enter a group |
| `group.exit [--depth N]` | leave a group |
| `group.ungroup [layer]` | ungroup the selected group |
| `layer.cut [layer]` | cut a layer |
| `layer.label-color <layer> <colour|none>` | set label colour |
| `layer.parent <layer> <parent|none>` | set layer parent |
| `select.all` | select all layers |
| `align left|center|right|top|middle|bottom` | align selection |
| `distribute [horizontal|vertical]` | distribute selection |

```bash
MotionCraft cli layer.add text --content "Hello" --color "#ffffffff"
MotionCraft cli layer.add shape circle --label "Dot"
MotionCraft cli layer.select selected
MotionCraft cli align center
```

### Properties

| Command | Does |
|---|---|
| `transform.set <layer> location|scale|pivot|skew|tilt <x> <y> [z]` | set transform values |
| `transform.set <layer> rotation <degrees>` | set rotation |
| `transform.set <layer> opacity <0..1>` | set opacity |
| `fill.set <layer> [--color #aarrggbb] [--type color|none|...]` | set fill |
| `blend.set <layer> <mode>` | set blend mode |
| `text.set <layer> [--content T] [--font F] [--size N] [--align left|center|right] [--color #aarrggbb]` | edit a text layer |
| `prop.set <layer> <property> <value...>` | set any property (see keyframe refs) |
| `scene.attr <name> [value]` | set scene attribute (precompose/retime/depthOrder/...) |

```bash
MotionCraft cli transform.set selected location 960 540
MotionCraft cli transform.set selected opacity 0.8
MotionCraft cli fill.set selected --color "#ff3366ff"
MotionCraft cli text.set selected --content "New text" --size 96
```

### Effects

| Command | Does |
|---|---|
| `effect.list [query]` | list effect catalog with params |
| `effect.add <layer> <effect id|key|name>` | add an effect to a layer |
| `effect.remove|duplicate <layer> <index>` | remove/duplicate an effect |
| `effect.move <layer> <from> <to>` | reorder effects |
| `effect.set <layer> <index> <param> <value...>` | set an effect parameter |
| `effect.hide|show <layer> <index>` | toggle an effect |
| `effect.reset <layer> <index>` | reset effect to defaults |
| `effect.apply-children <layer> <index> [on|off]` | toggle apply-to-children |

```bash
MotionCraft cli effect.list blur
MotionCraft cli effect.add selected <effect id|key|name>
MotionCraft cli effect.set selected 0 <param> <value>
```

### Keyframes and curva

| Command | Does |
|---|---|
| `keyframe.list <layer> <property>` | list keyframes with curva easing |
| `keyframe.add <layer> <property> [--at ms] [--value v]` | add a keyframe |
| `keyframe.remove <layer> <property> <index>` | remove a keyframe |
| `keyframe.move <layer> <property> <index> --at ms` | move a keyframe in time |
| `keyframe.set <layer> <property> <index> <value...>` | set a keyframe value |
| `curva.set <layer> <property> <keyframeIndex> <x1> <y1> <x2> <y2>` | set cubic-bezier curva handles |
| `curva.set <layer> <property> <keyframeIndex> --easing "<type> <params>"` | set any easing type |
| `curva.get <layer> <property>` | read keyframes and curva |

```bash
MotionCraft cli keyframe.add selected opacity --at 0 --value 0
MotionCraft cli keyframe.add selected opacity --at 1000 --value 1
MotionCraft cli curva.set selected opacity 0 0.25 0.1 0.25 1
MotionCraft cli keyframe.list selected opacity
```

### Media, preview, export

| Command | Does |
|---|---|
| `media.add <file>` | import image/video/audio as a layer |
| `preview.screenshot <path.png> [--width W] [--height H] [--ms N]` | render the current frame to PNG |
| `preview.quality Auto|Full|Half|Quarter` | set preview quality |
| `export.video <path.mp4> [--fps N] [--short-side N] [--codec h264|hevc|av1|vp9] [--container mp4|mov|webm|mkv]` | export video with the real exporter |
| `export.frame <path.png> [--ms N]` | export one full-resolution frame |
| `panel.open <name>` | open an editor panel |
| `preview.mode grid|pixel|solo|camera [on|off]` | toggle preview modes |

```bash
MotionCraft cli media.add photo.png
MotionCraft cli preview.screenshot frame.png --ms 1000
MotionCraft cli export.video out.mp4 --fps 30 --codec h264 --container mp4
MotionCraft cli export.frame frame.png --ms 1000
```

### Headless

| Command | Does |
|---|---|
| `headless info|render|export ...` | run without GUI (see headless help) |

```bash
MotionCraft cli headless info scene.xml
MotionCraft cli headless render scene.xml frame.png --ms 1000
MotionCraft cli headless export scene.xml out.mp4 --fps 30
```

## Notes

- `export.video` codecs: `h264` (alias `avc`), `hevc` (alias `h265`),
  `av1`, `vp9`, `prores`, `apv`. Containers: `mp4`, `mov`, `webm`,
  `mkv`; the container defaults to the output file extension.
- Colors are `#aarrggbb` (alpha first), for example `#ffffffff` is
  opaque white.
- `project.new` defaults: title `MotionCraft CLI`, 1080x1080, 30 fps.
- Commands that need an open project fail with `no project open in the
  GUI; run project.new or project.open first`.
