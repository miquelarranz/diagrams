#!/bin/sh
# Starts the bundled PlantUML renderer (inside the container only; skipped when
# START_PLANTUML=false, as on Fly where PlantUML is its own app), then the app.
set -e
if [ "${START_PLANTUML:-true}" != "false" ]; then
  java -Djava.awt.headless=true -jar /opt/plantuml.jar -picoweb:8081:127.0.0.1 >/tmp/plantuml.log 2>&1 &
fi
cd /app/apps/api
exec node_modules/.bin/tsx src/server.ts
