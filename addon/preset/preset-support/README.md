# Preset Support (bundled addon)

This addon ships with the MotionCraft repository in
`addon/preset/preset-support/`. MotionCraft itself only opens and
saves native project documents; this support addon translates
external preset XML files into native projects so shared presets
keep opening, and writes a native project back out as preset XML
when that export option is chosen. Saving always stays in the
native JSON format; XML is an export option only.

## Usage

Zip this folder and install it
with the **Install addon (.zip)** button on the MotionCraft home page.
An **Import preset file** button appears; pick an external preset
`.xml` file and it opens in the editor and saves back in the native
format. Projects saved before the native format also open through this
addon, without their stored files being changed. The export sheet
also gains a **Preset XML** option that downloads the current project
as a preset `.xml` file, which opens again through the same import
path. Remove the addon and both options disappear again.

## Contents

- `manifest.json` registers the import-file and export-file capabilities with the UI
- `handler.cjs` entry point called by the MotionCraft server
- `src/translate.cjs` external preset XML to native document translator
- `src/export-xml.cjs` native document to external preset XML writer
- `src/id-map.cjs` external effect/shape/parameter name tables, read in both directions

## License

This bundled addon is part of MotionCraft and is licensed under
AGPL-3.0-only; see `../../../LICENSE` in the repository root.

## Trademark notice

Alight Motion is a trademark of its respective owner. The name is used here only to identify file-format compatibility. This project is not affiliated with, endorsed by, or sponsored by Alight Motion.
