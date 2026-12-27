# MotionCraft Skills

Skills for driving MotionCraft, the desktop motion graphics editor,
from an AI agent. The skill teaches the agent the MotionCraft CLI:
how to check the editor, read its state, build a project layer by
layer, animate with keyframes and curves, verify frames visually, and
export video. A headless mode renders and exports scene files with no
GUI at all.

## Skills available

| Skill | File | Use it when |
|---|---|---|
| `motioncraft` | `SKILL.md` | Creating or editing a MotionCraft project, adding layers, effects, or keyframes, rendering a frame, or exporting video through the CLI |

One skill ships today. It covers the whole CLI surface: the GUI
controller with its 76 commands, and the headless `info`, `render`,
and `export` commands.

## Package contents

| File | Contents |
|---|---|
| `SKILL.md` | The `motioncraft` skill: workflow, command groups, rules |
| `README.md` | This guide: install, usage, skill list |
| `references/CLI.md` | Complete CLI reference: every command, headless mode, port, JSON output, exit codes, examples |
| `references/HELP.txt` | The CLI built-in help, exactly as `MotionCraft cli help` prints it |

## Install

Copy the skill folder into your agent's skills directory. For agents
that read skills from `~/.agents/skills/`:

```bash
mkdir -p ~/.agents/skills/motioncraft
cp -r SKILL.md references ~/.agents/skills/motioncraft/
```

Other agents use their own skills folder; the layout is the same one
folder per skill, with `SKILL.md` at its root. Keep `references/CLI.md` and
`references/HELP.txt` beside it so the agent can read the full reference.

You also need MotionCraft itself, desktop build 1.0.0 or newer. The
CLI is desktop only; there is no CLI on Android or iOS. The v1.0.0
release also ships an unsigned iOS IPA for sideloading.

## Usage

1. Open MotionCraft. The GUI starts its CLI controller automatically
   on `127.0.0.1:47653`.
2. Ask the agent for the edit, for example: "make a 1920x1080 intro,
   title fades in over one second, export MP4".
3. The agent drives the editor through the CLI and shows you the
   result. Edits appear in the open window live and share its undo
   history.

Without the GUI, the agent uses headless mode on a scene XML file:

```bash
MotionCraft cli headless render scene.xml frame.png --ms 1000
MotionCraft cli headless export scene.xml out.mp4
```

On Linux with the AppImage, call the AppImage itself:

```bash
./MotionCraft-1.0.0-linux-x86_64.AppImage cli ping
```

## How the skill works

The agent follows a fixed order: `ping` to check the editor, `state`
and `help` to read the current project, `project.new` or
`project.open`, then layers, effects, and keyframes, a
`preview.screenshot` to verify the frame visually, and finally
`export.video`. Every command answers in JSON, so the agent reads
results instead of guessing.

Current state: Community works, feed `DDGXO/MotionCraft-Community` with 37 items. Effect packs use `.mcfx`, community bundles and presets use `.mcfc`, tools use `.mctool`, brushes use `.mcbrush`. Report a problem and Suggest a feature post to `https://motioncraft.dgxohq.com/api/feedback`, which has no server behind it yet. AI models download from the `ai-models` releases of `DDGXO/MotionCraft`, and the update check reads the same repository's releases.

Full details: `references/CLI.md` for the complete reference, `references/HELP.txt` for the
built-in help text.
