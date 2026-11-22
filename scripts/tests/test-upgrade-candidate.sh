#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
work=$(mktemp -d)
id=${GITHUB_RUN_ID:-$$}
project=openstormon-upgrade-$id
restore_project=openstormon-restore-rollback-$id
mkdir "$work/active" "$work/rollback"
git show v2.3.21-osm.1:deployment/compose.yml > "$work/active/compose.yml"
cp "$work/active/compose.yml" "$work/rollback/compose.yml"
cp deployment/{backup.sh,verify.sh} "$work/active/"
cp deployment/restore.sh "$work/rollback/"
cleanup() {
  (cd "$work/active"; docker compose -p "$project" down --remove-orphans) || true
  if [[ -f "$work/rollback/.env" ]]; then
    (cd "$work/rollback"; docker compose -p "$restore_project" down --remove-orphans) || true
  fi
  sudo rm -rf -- "$work"
}
trap cleanup EXIT
sed -e "s/REPLACE_WITH_STRONG_RANDOM_VALUE/$(openssl rand -hex 24)/" \
    -e "s/REPLACE_WITH_INDEPENDENT_RANDOM_VALUE/$(openssl rand -hex 24)/" \
    -e 's/^APP_BIND_IP=.*/APP_BIND_IP=127.0.0.1/' \
    deployment/.env.example > "$work/active/.env"
wait_for_app() {
  for attempt in $(seq 1 90); do
    if curl -kfsS --max-time 5 https://127.0.0.1:8443/ > "$work/index.html" 2>/dev/null &&
      grep -Fq '<title>OpenStorMon</title>' "$work/index.html"; then
      return
    fi
    sleep 3
  done
  docker compose ps
  exit 1
}
check_fixture() {
  docker compose exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U postgres -d xormon \
    -c 'SELECT value FROM verification.upgrade_fixture' | grep -Fx old-version-fixture
}
cd "$work/active"
export COMPOSE_PROJECT_NAME="$project"
docker compose up -d --no-build
wait_for_app
docker compose exec -T timescaledb psql -XAt -v ON_ERROR_STOP=1 -U postgres -d xormon <<'SQL'
CREATE SCHEMA verification;
CREATE TABLE verification.upgrade_fixture (value text);
INSERT INTO verification.upgrade_fixture VALUES ('old-version-fixture');
SQL
sudo sh -c 'printf "%s\n" old-file-fixture > files/verification-fixture.txt'
docker compose stop openstormon
sudo env COMPOSE_PROJECT_NAME="$project" bash backup.sh
backup=$(sudo find "$work/active/backups" -mindepth 1 -maxdepth 1 -type d -print -quit)
cp "$root/deployment/compose.yml" compose.yml
docker compose up -d --no-build openstormon
wait_for_app
OPENSTORMON_VERIFY_INSECURE=1 bash verify.sh
check_fixture
sudo grep -Fx old-file-fixture files/verification-fixture.txt
docker compose down
cd "$work/rollback"
export COMPOSE_PROJECT_NAME="$restore_project"
sudo bash restore.sh "$backup" "$restore_project"
sudo chown "$(id -u):$(id -g)" .env
docker compose up -d --no-build openstormon
wait_for_app
check_fixture
sudo grep -Fx old-file-fixture files/verification-fixture.txt
echo 'Old image to candidate migration and rollback onto fresh data passed.'
