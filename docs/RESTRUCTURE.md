# Restructure notes

The repository follows the layout of large editor projects: the root
is only an entrance, runnable applications live in `apps/`, libraries
split per domain in `packages/`, deployable services in `services/`,
extensions in `addon/`, and assets, user data, docs, and
tests each have their own folder. See `STRUCTURE.md` for the map.

The server maps the editor's URLs onto the package locations, so the
physical layout does not leak into the editor. The project route is
`/project/<id>`.

Projects use the native `motioncraft-project` v2 JSON format
(`project.json`), and the core only opens native documents. External
preset XML files enter and leave through the bundled support addon
in `addon/preset/` (Preset Support) — import translates them into
native projects, export writes native projects back out as preset
XML — the only code that knows external schemas and identifier
tables. Effect and shape
definitions use semantic identifiers taken from each
definition's own title (`motioncraft.effect.<slug>`,
`motioncraft.shape.<slug>`); effect thumbnails are generated in
code, not stored as assets.

Addons are installed from zip by the user, stored under
`addon/installed/`, and registered through their manifest; the
interface draws addon import and export controls from the
manifest.

Run the editor with:

    node services/server/server.cjs

Then open http://localhost:3000/.
