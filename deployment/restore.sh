#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 2 && $2 =~ ^openstormon-restore-[a-z0-9][a-z0-9_-]*$ ]] || {
  echo 'Usage: restore.sh BACKUP_DIRECTORY openstormon-restore-UNIQUE_ID' >&2
  exit 2
}
backup=$(realpath -- "$1")
project=$2
cd "$(dirname "$0")"
for path in .env data files ssh-keys; do
  [[ ! -e $path && ! -L $path ]] || { echo "Refusing nonempty restore destination: $path" >&2; exit 1; }
done
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]] || {
  echo 'Restore project already has containers.' >&2
  exit 1
}
(cd "$backup"; sha256sum -c --strict SHA256SUMS)
(
  cd "$backup"
  for member in openstormon-db.dump openstormon-files.tar.gz environment.env; do
    [[ -f $member && ! -L $member ]]
    grep -Eq "^[[:xdigit:]]{64}  ${member//./[.]}$" SHA256SUMS
  done
)
install -m 600 "$backup/environment.env" .env
set -a
source ./.env
set +a
[[ $DB_HOST == timescaledb && $DB_DATABASE =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ && $DB_DATABASE != postgres ]]
mkdir -m 700 files ssh-keys data
python3 -m tarfile -e "$backup/openstormon-files.tar.gz" files --filter data
chown -R "${XORMON_UID:-1001}:${XORMON_GID:-1001}" files ssh-keys
compose=(docker compose -p "$project" --env-file .env -f compose.yml)
"${compose[@]}" up -d --wait --wait-timeout 150 timescaledb
"${compose[@]}" exec -T timescaledb createdb -U "$DB_USERNAME" -T template0 "$DB_DATABASE"
sql=("${compose[@]}" exec -T timescaledb psql -X -v ON_ERROR_STOP=1 -U "$DB_USERNAME" -d "$DB_DATABASE")
"${sql[@]}" -c 'CREATE EXTENSION timescaledb;' -c 'SELECT timescaledb_pre_restore();'
"${compose[@]}" exec -T timescaledb pg_restore --exit-on-error --no-owner -U "$DB_USERNAME" -d "$DB_DATABASE" < "$backup/openstormon-db.dump"
"${sql[@]}" -c 'SELECT timescaledb_post_restore();'
printf 'Restore complete. Inspect data before starting the service with Compose project %s.\n' "$project"
