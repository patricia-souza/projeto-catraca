#!/usr/bin/env bash
# Sobe o produto completo (Postgres + app). A app aplica migrações e seed na subida.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="${CATRACA_PROJECT:-catraca}"
docker compose up -d --build --wait
PORT="${CATRACA_PORT:-3000}"
echo "Catraca no ar: WEB=http://localhost:${PORT}  API=http://localhost:${PORT}"
