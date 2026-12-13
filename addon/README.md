# MotionCraft Addons

Addons extend MotionCraft without touching the core in `apps`,
`packages`, or `services`. Each addon is a folder with a
`manifest.json` describing it and a `handler.cjs` entry point the
server calls. The system follows the modloader pattern: a strict
manifest, declared host/API version ranges, dependencies and
conflicts between addons, granular permissions the user approves
before any addon code runs, a recorded SHA-256 of the package that
is verified before loading, a load/enable/disable/unload lifecycle
with reverse-order cleanup, quota-bound per-addon storage, and
contributions placed into host slots by kind and priority.

## Bundled addons

Their source ships with the repository under `addon/preset/`,
so cloning MotionCraft includes them. Install a bundled addon
once from the home page (zip its folder) and approve its
permissions before its buttons and panels appear.

- `preset/preset-support` - **Preset Support**: opens external preset
  XML files and exports native projects back to preset XML.
  MotionCraft itself only opens native project documents; this
  addon translates in both directions.
- `preset/audio-easing` - **Audio Easing**: declares a panel
  contribution in the `editor/audio` slot; an audio envelope drives
  the interpolation progress between two existing keyframes. The
  panel UI is hosted by the core in the Audio tab.
- `preset/audio-studio` - **Audio Studio**: declares a panel
  contribution in the `editor/audio` slot and the `storage`
  permission; per-layer sound shaping for audio and video layers
  (speed-follow, pitch keep/follow, volume, semitone pitch shift,
  echo, low-pass). The panel UI is hosted by the core in the Audio
  tab and only appears while the addon is enabled.

## Manifest

```json
{
  "schemaVersion": 1,
  "id": "my-addon",
  "name": "My Addon",
  "version": "1.0.0",
  "category": "tools",
  "description": "What it does.",
  "entry": "handler.cjs",
  "engines": { "motioncraft": ">=0.0.1 <1.0.0", "api": "^1.0.0" },
  "permissions": ["import-file", "storage", "contributions"],
  "dependencies": { "other-addon": "^1.0.0" },
  "conflicts": { "broken-addon": "*" },
  "capabilities": [
    {
      "type": "import-file",
      "id": "my-import",
      "label": "Import my file",
      "buttonLabel": "Import",
      "accept": ".myext"
    }
  ],
  "contributions": [
    {
      "kind": "panel",
      "id": "my-panel",
      "slot": "inspector",
      "priority": 10,
      "label": "My panel"
    }
  ]
}
```

The schema is strict: unknown fields, wrong types, duplicate ids,
a non-semantic `version`, an invalid version range, or an unknown
permission reject the manifest with a named reason in the log.
`version` is semantic (`MAJOR.MINOR.PATCH`); ranges accept
comparators (`>=`, `<=`, `>`, `<`, `=`), caret and tilde ranges,
wildcards (`1.x`, `*`), space-separated AND, and `||` alternatives.
An addon whose `engines` range excludes this MotionCraft or addon
API version is refused at install and disabled with a message if
the host later moves out of range. `dependencies` must be installed
(and enabled before this addon enables) at a satisfying version;
an installed or enabled `conflicts` match blocks install or enable.
Manifests from before `schemaVersion` stay readable, with
permissions derived from their capabilities.

## Permissions and approval

Permissions are granular: `import-file`, `export-file`,
`import-link`, `media`, `network`, `storage`, and `contributions`.
Every capability needs its matching permission declared. Installing
an addon does not run it: the home page lists the declared
permissions and the user approves the ones they accept (approval
can be partial; each capability checks its own permission).
Approval and enable state persist beside the installed folders in
`addon/installed/.addon-state.json`. Permissions gate the host APIs
and are the user's consent record; they are not a sandbox, because
an approved handler runs in the server process.

Install also records the SHA-256 of the package contents. The hash
is verified before the handler is loaded, so editing an installed
package in place makes it `integrity-failed` until it is
reinstalled and approved again. Reinstalling the identical package
keeps its approval. Addons that were already installed before the
state file existed are migrated once (hash recorded, permissions
approved, enabled) so upgrading the host does not break them.

## Lifecycle and the activation API

Install, approve, enable (load, activate, register contributions),
disable (deactivate, then clean up every registration in reverse
order), unload (also drop the module from the require cache), and
uninstall are separate steps, exposed on the home page and at
`POST /api/addons/{install,approve,enable,disable,unload,uninstall}`
(local requests only). A handler may export `activate(api)` and
`deactivate()`; capability handlers also receive the same `api`
object. The API offers:

- `api.addon` / `api.host`: ids and versions.
- `api.permissions.has(name)` / `list()`: the approved set.
- `api.storage`: `get`, `set`, `delete`, `keys`, `clear`, `usage`
  over one JSON file per addon with a 1 MB quota. Storage is bound
  to the addon id by construction; there is no way to address
  another addon's storage. It survives disable and reinstall, and
  is removed on uninstall.
- `api.contributions.register(contribution)`: register a `menu`,
  `panel`, `tool`, `effect-provider`, or `render-pass` contribution
  with `id`, `slot`, `priority` (higher first), and `label`.
  Declarative manifest contributions register the same way.
  Registrations are removed when the addon is disabled or unloaded.
  `GET /api/addons/contributions?kind=&slot=` lists them in
  priority order; the client helper is `fetchAddonContributions`
  in `packages/format/src/core/native/addon-import-client.js`.
- `api.onDispose(fn)`: resource scope; functions run in reverse
  registration order on disable, after `deactivate()`.
- `api.log(message)`: server log with the `[ADDON]` prefix.

## Capabilities

A capability is `import-link` (a labelled link box on the home
page; the handler exports `importLink({ url, project, api })`),
`import-file` (a labelled file button; the handler exports
`importFile({ text, filename, fallback, api })`), or `export-file`
(a labelled export option; the handler exports
`exportFile({ project, filename, api })` and returns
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
`media({ pid, name, api })` returning `{ content, contentType }`
and declare the `media` permission.

## Installing

Zip the addon folder with `manifest.json` at the zip root, then use
**Install addon (.zip)** on the home page and approve the
permissions it asks for. Installed addons live in
`addon/installed/<id>` and can be disabled or removed from the
home page. An addon that other enabled addons depend on cannot be
disabled or removed until those dependents are dealt with.

## License

The addon system and the bundled support addon is part of
MotionCraft and are licensed under AGPL-3.0-only; see `../LICENSE`
and `../docs/LICENSE.md`. Addons made by users are the work of
their authors and carry their own licensing.

## Trademark notice

Alight Motion is a trademark of its respective owner. The name is used here only to identify file-format compatibility. This project is not affiliated with, endorsed by, or sponsored by Alight Motion.
