# Provenance

This document records the sources behind the preset addon in
`addon/preset/` (`preset-support`) and what material that addon
contains.

## Sources

The addon translates external preset XML documents into MotionCraft
native project documents, and can also write a native project
document back out as preset XML for export. The format details it
relies on - element and attribute names, effect, shape, and parameter identifiers,
easing names, media URI schemes, and value conventions such as
alpha-first hex colours and keyframe time units - were recorded from
example preset XML files created by the project's own contributors
and from observing the structure and behaviour of those files. The
translator code was written for MotionCraft.

## Identifier tables

The addon carries an identifier table (`src/id-map.cjs`) mapping
external effect, shape, and parameter names to MotionCraft's own
semantic identifiers and parameter keys. The table holds names and
mappings only, recorded so that a user's own preset file can be
recognised and translated. The export direction reads the same
table backwards to choose the external names written into exported
preset XML.

## What gets translated

The addon only translates preset material the user supplies
themselves: a preset XML file the user picks from their own device.
Nothing is fetched from any third-party server. The translated result
is a MotionCraft native project document; the user's original file is
not modified. Export writes a new preset XML file from a native
document the user has open; saving a project stays in the native
format.

## Contents

The addon contains code and documentation written for MotionCraft,
using only Node.js built-in modules and its own files. It bundles no
images, icons, fonts, audio, or other binary assets, and no vendored
libraries.

## Trademark notice

Alight Motion is a trademark of its respective owner. The name is
used here only to identify file-format compatibility. This project is
not affiliated with, endorsed by, or sponsored by Alight Motion.
