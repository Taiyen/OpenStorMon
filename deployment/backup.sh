#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
set -a
source ./.env
set +a
compose=(docker compose --env-file .env -f compose.yml)
if [[ -n $("${compose[@]}" ps --status running -q openstormon) ]]; then
  echo 'Stop openstormon before taking this consistent DB/files backup. Leave timescaledb running.' >&2
  exit 1
fi
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
working=$(mktemp -d "backups/.${stamp}.XXXXXX")
trap 'rm -f -- "$working"/{openstormon-db.dump,openstormon-files.tar.gz,environment.env,SHA256SUMS}; rmdir -- "$working"' EXIT
"${compose[@]}" exec -T timescaledb pg_dump -U "$DB_USERNAME" -d "$DB_DATABASE" -Fc > "$working/openstormon-db.dump"
tar -czf "$working/openstormon-files.tar.gz" -C files .
install -m 600 .env "$working/environment.env"
(cd "$working"; sha256sum openstormon-db.dump openstormon-files.tar.gz environment.env > SHA256SUMS)
destination="backups/$stamp"
mv -T --no-clobber "$working" "$destination"
[[ ! -e "$working" ]]
trap - EXIT
echo "Backup completed: $destination"
