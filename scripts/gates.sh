#!/usr/bin/env bash
# Gates do projeto: instala deps, typecheck, build e testes automatizados contra um Postgres efêmero.
set -euo pipefail
cd "$(dirname "$0")/.."
export CATRACA_TEST_DB_PORT="${CATRACA_TEST_DB_PORT:-55432}"
COMPOSE=(docker compose -p "${CATRACA_PROJECT:-catraca}-gates" -f docker-compose.gates.yml)
cleanup() { "${COMPOSE[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "==> deps";       npm ci --no-audit --no-fund --loglevel=error
echo "==> typecheck";  npm run -s typecheck
echo "==> build";      npm run -s build
echo "==> db de teste"; "${COMPOSE[@]}" up -d --wait
echo "==> testes"
DATABASE_URL="postgres://catraca:catraca@localhost:${CATRACA_TEST_DB_PORT}/catraca_test" npx vitest run --reporter=verbose
echo "==> gates OK"
