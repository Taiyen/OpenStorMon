#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
set -a
source ./.env
set +a

stamp=$(date '+%Y%m%d-%H%M%S')
destination="backups/$stamp"
mkdir -p "$destination"
chmod 700 "$destination"

docker compose --env-file .env -f compose.yml exec -T timescaledb \
  pg_dump -U "$DB_USERNAME" -d "$DB_DATABASE" -Fc \
  > "$destination/openstormon-db.dump"
tar -czf "$destination/openstormon-files.tar.gz" -C files .
cp .env "$destination/environment.env"
chmod 600 "$destination/environment.env"
sha256sum "$destination"/* > "$destination/SHA256SUMS"
echo "Backup completed: $destination"
