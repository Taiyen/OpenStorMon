#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: Docker Engine is not installed." >&2
  exit 1
}
docker compose version >/dev/null 2>&1 || {
  echo "ERROR: Docker Compose plugin is not installed." >&2
  exit 1
}

if [[ ! -f .env ]]; then
  cp .env.example .env
  chmod 600 .env
  echo "Created .env. Replace DB_PASSWORD and APP_SECRET, then run again."
  exit 2
fi

if grep -q 'REPLACE_WITH_' .env; then
  echo "ERROR: replace all example secret values in .env first." >&2
  exit 1
fi

set -a
source ./.env
set +a

if [[ "$DB_PASSWORD" == "$APP_SECRET" ]]; then
  echo "ERROR: DB_PASSWORD and APP_SECRET must be different." >&2
  exit 1
fi

mkdir -p data files ssh-keys backups
chmod 700 ssh-keys backups
chmod 750 files

if [[ ! "$XORMON_UID" =~ ^[1-9][0-9]*$ || ! "$XORMON_GID" =~ ^[1-9][0-9]*$ ]]; then
  echo "ERROR: XORMON_UID and XORMON_GID must be positive numeric IDs." >&2
  exit 1
fi
chown -R "$XORMON_UID:$XORMON_GID" files ssh-keys

docker image inspect openstormon:2.4.30-osm.1 >/dev/null
docker image inspect timescale/timescaledb:2.29.2-pg16 >/dev/null
docker compose --env-file .env -f compose.yml config --quiet
docker compose --env-file .env -f compose.yml up -d --no-build
docker compose --env-file .env -f compose.yml ps
