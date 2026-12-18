#!/bin/sh
# Kart Chaos full-stack launcher (no dependencies to install)
echo "Starting Kart Chaos at http://localhost:${PORT:-8080}"
node server/server.js
