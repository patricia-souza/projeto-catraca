#!/usr/bin/env bash
# Derruba tudo que a subida iniciou. Use --purge para apagar também os dados (volume).
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME="${CATRACA_PROJECT:-catraca}"
if [[ "${1:-}" == "--purge" ]]; then
  docker compose down --remove-orphans --volumes
else
  docker compose down --remove-orphans
fi
