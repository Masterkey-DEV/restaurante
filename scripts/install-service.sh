#!/usr/bin/env bash
set -euo pipefail

# Instala el servicio systemd de RestoPro.
# Uso: sudo ./scripts/install-service.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "Instalando servicio restopro-server..."

cp "$SCRIPT_DIR/restopro-server.service" /etc/systemd/system/restopro-server.service
systemctl daemon-reload
systemctl enable restopro-server.service
systemctl start restopro-server.service

echo "Servicio instalado y arrancado."
echo "Estado: systemctl status restopro-server"
echo "Logs: journalctl -u restopro-server -f"
