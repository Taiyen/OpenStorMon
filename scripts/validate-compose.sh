#!/usr/bin/env bash
# Validate sample Compose inputs without touching deployment/.env.
set -euo pipefail
repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/openstormon-compose-check.XXXXXXXX")
cleanup() {
  rm -f -- "$work_dir/compose.yml" "$work_dir/.env"
  rmdir -- "$work_dir"
}
trap cleanup EXIT
cp -- "$repo_root/deployment/compose.yml" "$work_dir/compose.yml"
cp -- "$repo_root/deployment/.env.example" "$work_dir/.env"
docker compose --project-name openstormon-config-check \
  --project-directory "$work_dir" --env-file "$work_dir/.env" \
  -f "$work_dir/compose.yml" config --quiet
