#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v curl >/dev/null
set -a
source ./.env
set +a
compose=(docker compose --env-file .env -f compose.yml)
container=$("${compose[@]}" ps -q openstormon)
[[ -n "$container" ]]
expected_image=$(docker image inspect openstormon:2.4.30-osm.1 --format '{{.Id}}')
[[ $(docker inspect "$container" --format '{{.Image}}') == "$expected_image" ]]
[[ $(docker inspect "$container" --format '{{.HostConfig.Privileged}}') == false ]]
expected_uid=${XORMON_UID:-1001}
[[ $expected_uid =~ ^[1-9][0-9]*$ ]]
proc=$("${compose[@]}" exec -T openstormon sh -c 'ps -eo uid,args')
awk -v uid="$expected_uid" '$1==uid && /node .*dist\/process-manager\/index\.js/ { found=1 } END { exit !found }' <<< "$proc"
db=("${compose[@]}" exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U "$DB_USERNAME" -d "$DB_DATABASE")
[[ $("${db[@]}" -c "select extversion from pg_extension where extname='timescaledb'") == 2.29.2 ]]
[[ $("${db[@]}" -c "select current_setting('server_version_num')::int / 10000") == 16 ]]
[[ $("${db[@]}" -c 'show timescaledb.license') == timescale ]]
url=${OPENSTORMON_VERIFY_URL:-https://127.0.0.1:${APP_PORT}/}
curl_opts=(--fail --silent --show-error --max-time 20)
if [[ ${OPENSTORMON_VERIFY_INSECURE:-0} == 1 ]]; then curl_opts+=(--insecure); fi
curl "${curl_opts[@]}" "$url" >/dev/null
echo 'Running image, non-root process, database extension and HTTPS checks passed.'
