# Zip import and export

`GET /api/export.zip` downloads every diagram as `.puml` files in folders mirroring the tree. `POST /api/import` (multipart `file`) recreates them for the signed-in user; existing diagrams (same folder and title) are skipped, files with other extensions are ignored, and zips with `../` paths or over the size limits (10 MB zip, 50 MB unpacked, 5000 files) are rejected. Both are buttons in the app header. Only built-in themes travel in a zip (as `!theme <id>`); a custom theme is not exported.
