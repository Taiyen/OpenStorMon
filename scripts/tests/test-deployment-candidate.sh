#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
run=${GITHUB_RUN_ID:-$$}
project=openstormon-ci-$run
restore_project=openstormon-restore-$run
source_dir=$work/source
restore_dir=$work/restore
mkdir "$source_dir" "$restore_dir"
for dir in "$source_dir" "$restore_dir"; do
  cp deployment/{compose.yml,verify.sh,backup.sh,restore.sh,.env.example} "$dir/"
done
cleanup() {
  (cd "$source_dir"; docker compose -p "$project" down --remove-orphans) || true
  if [[ -f $restore_dir/.env ]]; then
    (cd "$restore_dir"; docker compose -p "$restore_project" down --remove-orphans) || true
  fi
  sudo rm -rf -- "$work"
}
trap cleanup EXIT
password=$(openssl rand -hex 24)
secret=$(openssl rand -hex 24)
sed -e "s/REPLACE_WITH_STRONG_RANDOM_VALUE/$password/" \
    -e "s/REPLACE_WITH_INDEPENDENT_RANDOM_VALUE/$secret/" \
    -e 's/^APP_BIND_IP=.*/APP_BIND_IP=127.0.0.1/' \
    "$source_dir/.env.example" > "$source_dir/.env"

wait_for_app() {
  for attempt in $(seq 1 90); do
    if curl -kfsS --max-time 5 https://127.0.0.1:8443/ > "$work/index.html" 2>/dev/null &&
      grep -Fq '<title>OpenStorMon</title>' "$work/index.html"; then
      return
    fi
    sleep 3
  done
  docker compose logs --tail=80
  exit 1
}

cd "$source_dir"
export COMPOSE_PROJECT_NAME="$project"
docker compose up -d --no-build
wait_for_app
OPENSTORMON_VERIFY_INSECURE=1 bash verify.sh
base=https://127.0.0.1:8443
response="$work/response.json"
request() {
  local label=$1
  shift
  status=$(curl -ksS --max-time 15 -o "$response" -w '%{http_code}' "$@")
  printf '%s HTTP %s\n' "$label" "$status"
}
request 'Anonymous OTel endpoint' "$base/api/otel/v1/licensed"
[[ $status == 401 || $status == 403 ]]
request 'Incorrect credentials' -H "Origin: $base" -H 'Sec-Fetch-Site: same-origin' \
  -H 'Content-Type: application/json' -d '{"username":"xormon","password":"invalid-ci-fixture"}' \
  "$base/api/session/v1/login"
[[ $status == 401 ]]
request 'Valid first-login credentials' -H "Origin: $base" -H 'Sec-Fetch-Site: same-origin' \
  -c "$work/cookies" -H 'Content-Type: application/json' \
  -d '{"username":"xormon","password":"xormon"}' "$base/api/session/v1/login"
[[ $status == 200 || $status == 201 ]]
jq -e '.statusCode == 200' "$response" >/dev/null || {
  jq '{statusCode, dataType:(.data|type)}' "$response"
  exit 1
}
request 'OTel with the upstream fresh-install trial' -b "$work/cookies" "$base/api/otel/v1/licensed"
[[ $status == 200 ]]
jq -e '.statusCode == 200 and (.data | type == "array" and length > 0)' "$response" >/dev/null
# This project and DB are created by this test. Remove only its trial fixture.
docker compose exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U postgres -d xormon \
  -c "DELETE FROM public.settings WHERE key = 'GLOB_LKEY'" | grep -Fx 'DELETE 1'
request 'OTel without upstream entitlement' -b "$work/cookies" "$base/api/otel/v1/licensed"
[[ $status == 200 ]]
jq -e '.statusCode == 200 and .data == []' "$response" >/dev/null || {
  jq '{statusCode, dataType:(.data|type), dataLength:(.data|length)}' "$response"
  exit 1
}
docker compose exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U postgres -d xormon <<'SQL'
CREATE SCHEMA verification;
CREATE TABLE verification.fixture (value text);
INSERT INTO verification.fixture VALUES ('openstormon-ci');
SQL
docker compose stop openstormon
sudo -E env COMPOSE_PROJECT_NAME="$project" bash backup.sh
backup=$(sudo find "$source_dir/backups" -mindepth 1 -maxdepth 1 -type d -print -quit)
docker compose down
cd "$restore_dir"
export COMPOSE_PROJECT_NAME="$restore_project"
sudo bash restore.sh "$backup" "$restore_project"
sudo chown "$(id -u):$(id -g)" .env
docker compose exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U postgres -d xormon \
  -c 'SELECT value FROM verification.fixture' | grep -Fx openstormon-ci
docker compose up -d --no-build openstormon
wait_for_app
OPENSTORMON_VERIFY_INSECURE=1 bash verify.sh
echo 'Candidate clean startup, authentication rejection, backup and restore passed.'
