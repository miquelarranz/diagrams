# Zip import and export

Both formats can be exported, one diagram as a picture or all of them as a zip.

**One diagram.** The editor downloads **SVG** and **PNG** for both formats, named after the diagram. Mermaid also has **Copy image** (a PNG on the clipboard). On a phone they are in the More actions menu.

**All diagrams.** `GET /api/export.zip` downloads every diagram as `.puml` files (`.mmd` for Mermaid) in folders mirroring the tree. `POST /api/import` (multipart `file`) recreates them for the signed-in user; existing diagrams (same folder, title and format) are skipped, files with other extensions are ignored, and zips with `../` paths or over the size limits (10 MB zip, 50 MB unpacked, 5000 files) are rejected. In the web app they are **Import diagrams…** and **Export all…** in the account menu. Only PlantUML's built-in themes travel in a zip (as `!theme <id>`); a custom theme is not exported. Mermaid files are written and read as they are, so neither a Mermaid diagram's theme nor its style is in the zip. A PlantUML diagram's own style travels as the marked `skinparam` block after the `@start...` line, or at the top of a source without one (after `!theme`), and import turns it back into the diagram's style; a block holding lines a style cannot express stays in the source.

A styled diagram with the `plain` theme is exported like this:

```plantuml
@startuml
!theme plain
' visual style start
skinparam roundCorner 8
' visual style end
[API] --> [DB]
@enduml
```

The lines between the markers are generated: import reads them back into the diagram's style and the next export writes them anew, so keep your own `skinparam` lines outside the block. A custom theme's text is not in the file, only the diagram's own style. Colors on one element are part of the source, so they are always exported (see [Visual styles](themes.md#visual-styles)).
