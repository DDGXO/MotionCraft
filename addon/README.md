# MotionCraft Addons

Addons extend MotionCraft without touching the core in `apps`,
`packages`, or `services`. Each addon is a folder with a
`manifest.json` describing its capabilities and a `handler.cjs` entry
point the server calls after the user installs the addon zip from the
home page. Removing an addon removes its UI again.

## Bundled support addon

Their source ships with the repository under `addon/preset/`,
so cloning MotionCraft includes it. Install the bundled addon
once from the home page (zip its folder) before its import and
export buttons appear.

- `preset/preset-support` - **Preset Support**: opens external preset
  XML files and exports native projects back to preset XML.
  MotionCraft itself only opens native project documents; this
  addon translates in both directions.

## Writing an addon

A capability is `import-link` (a labelled link box on the home
page; the handler exports `importLink({ url, project })`),
`import-file` (a labelled file button; the handler exports
`importFile({ text, filename, fallback })`), or `export-file`
(a labelled export option; the handler exports
`exportFile({ project, filename })` and returns
`{ xml, fileName, stats, warnings }`). Every capability carries
`label` and `buttonLabel`; file capabilities also carry `accept`.
Import handlers return a MotionCraft native project document:

```json
{
  "project": { "format": "motioncraft-project", "version": 2, "layers": [] },
  "projectName": "preset.json",
  "media": [{ "name": "song.mp3", "url": "/api/addon-media?..." }],
  "projects": [{ "name": "scene.xml", "title": "Scene" }]
}
```

Raw external XML is not accepted; translating it is the addon's job.
Addons that serve package media also export
`media({ pid, name })` returning `{ content, contentType }`.

## Installing

Zip the addon folder with `manifest.json` at the zip root, then use
**Install addon (.zip)** on the home page. Installed addons live in
`addon/installed/<id>` and can be removed from the home page.

## License

The addon system and the bundled support addon is part of
MotionCraft and are licensed under AGPL-3.0-only; see `../LICENSE`
and `../docs/LICENSE.md`. Addons made by users are the work of
their authors and carry their own licensing.

## Trademark notice

Alight Motion is a trademark of its respective owner. The name is used here only to identify file-format compatibility. This project is not affiliated with, endorsed by, or sponsored by Alight Motion.
