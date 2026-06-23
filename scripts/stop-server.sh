#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PID_FILE="$PROJECT_DIR/server.pid"
APP_NAME="restopro-local-server"

echo "Deteniendo RestoPro Local Server..."

if [ -f "$PID_FILE" ]; then
  PID=$(cat "$PID_FILE")
  if kill "$PID" > /dev/null 2>&1; then
    echo "Servidor detenido (PID $PID)."
  else
    echo "El proceso $PID no estaba activo."
  fi
  rm -f "$PID_FILE"
else
  pkill -x "$APP_NAME" > /dev/null 2>&1 || true
  echo "Servidor detenido."
fi
