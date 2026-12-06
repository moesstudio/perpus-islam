#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
MIGRATIONS_DIR="$ROOT_DIR/backend/migrations"

if [ -f "$ROOT_DIR/.env.local" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env.local"
  set +a
elif [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL belum diisi. Salin .env.example ke .env.local lalu isi DATABASE_URL." >&2
  exit 1
fi

if command -v sqlx >/dev/null 2>&1; then
  echo "Menjalankan migrasi via sqlx-cli..."
  sqlx migrate run --source "$MIGRATIONS_DIR" --database-url "$DATABASE_URL"
elif command -v psql >/dev/null 2>&1; then
  echo "Menjalankan migrasi via psql..."
  for f in "$MIGRATIONS_DIR"/*.sql; do
    echo "-> $f"
    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
  done
else
  echo "ERROR: sqlx-cli atau psql tidak ditemukan. Server turats-api juga menjalankan migrasi otomatis saat startup bila DATABASE_URL diisi." >&2
  exit 1
fi

echo "Semua migrasi PostgreSQL selesai."
