#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

APP_NAME="restopro-local-server"
PORT="${LOCAL_SERVER_PORT:-3001}"
JWT_SECRET="${JWT_SECRET:-restopro-local-secret-change-me}"
UPLOAD_DIR="${UPLOAD_DIR:-$PROJECT_DIR/uploads}"
DB_PATH="${DB_PATH:-$PROJECT_DIR/restopro.db}"
SERVER_BIN="$PROJECT_DIR/local-server/target/release/$APP_NAME"

mkdir -p "$UPLOAD_DIR"

if pgrep -x "$APP_NAME" > /dev/null 2>&1; then
  echo "El servidor ya está corriendo."
  exit 0
fi

export JWT_SECRET LOCAL_SERVER_PORT="$PORT" UPLOAD_DIR

cd "$PROJECT_DIR/local-server"

if [ -x "$SERVER_BIN" ]; then
  echo "Iniciando RestoPro Local Server (binario) en puerto $PORT..."
  nohup "$SERVER_BIN" "$DB_PATH" > "$PROJECT_DIR/server.log" 2>&1 &
else
  echo "No se encontró binario. Compilando e iniciando con cargo (puede tardar)..."
  nohup cargo run --release -- "$DB_PATH" > "$PROJECT_DIR/server.log" 2>&1 &
fi

PID=$!
echo "Servidor iniciado con PID $PID. Accede a http://localhost:$PORT/api/health"
echo "$PID" > "$PROJECT_DIR/server.pid"
