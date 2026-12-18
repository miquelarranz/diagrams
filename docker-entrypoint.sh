#!/bin/sh
# Starts the bundled PlantUML renderer (inside the container only), then the app.
set -e
java -Djava.awt.headless=true -jar /opt/plantuml.jar -picoweb:8081:127.0.0.1 >/tmp/plantuml.log 2>&1 &
cd /app/apps/api
exec node_modules/.bin/tsx src/server.ts
