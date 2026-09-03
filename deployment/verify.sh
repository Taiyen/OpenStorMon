#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

[[ -f .env ]] || {
  echo "ERROR: .env is missing." >&2
  exit 1
}

set -a
source ./.env
set +a

docker compose --env-file .env -f compose.yml config --quiet
docker image inspect openstormon:2.3.21-osm.1 \
  --format '{{range .Config.Env}}{{println .}}{{end}}' | \
  grep -qx 'OPENSTORMON_DISTRIBUTION=independent'
docker compose --env-file .env -f compose.yml exec -T timescaledb \
  pg_isready -U "$DB_USERNAME" -d postgres

available_version=$(docker compose --env-file .env -f compose.yml exec -T timescaledb \
  psql -At -U "$DB_USERNAME" -d postgres -c \
  "select default_version from pg_available_extensions where name='timescaledb';")
[[ "$available_version" == "2.29.2" ]] || {
  echo "ERROR: expected TimescaleDB 2.29.2, got $available_version" >&2
  exit 1
}

postgres_major=$(docker compose --env-file .env -f compose.yml exec -T timescaledb \
  psql -At -U "$DB_USERNAME" -d postgres -c \
  "show server_version_num;" | cut -c1-2)
[[ "$postgres_major" == "16" ]] || {
  echo "ERROR: expected PostgreSQL major 16, got $postgres_major" >&2
  exit 1
}

timescale_license=$(docker compose --env-file .env -f compose.yml exec -T timescaledb \
  psql -At -U "$DB_USERNAME" -d postgres -c \
  "show timescaledb.license;")
[[ "$timescale_license" == "timescale" ]] || {
  echo "ERROR: expected TimescaleDB community feature set, got $timescale_license" >&2
  exit 1
}

docker compose --env-file .env -f compose.yml ps

if command -v curl >/dev/null 2>&1; then
  curl --insecure --fail --silent --show-error \
    --max-time 20 "https://127.0.0.1:${APP_PORT}/" >/dev/null
  echo "HTTPS check: passed"
else
  echo "HTTPS check skipped: curl is not installed"
fi

echo "OpenStorMon selector, PostgreSQL, and TimescaleDB checks: passed"
