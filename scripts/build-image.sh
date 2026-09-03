#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

engine=${CONTAINER_ENGINE:-docker}
base_image=${XORMON_BASE_IMAGE:-xormon:2.3.21}
target_image=${OPENSTORMON_IMAGE:-openstormon:2.3.21-osm.1}
source_date_epoch=${SOURCE_DATE_EPOCH:-1788307200}

command -v "$engine" >/dev/null 2>&1 || {
  echo "ERROR: container engine not found: $engine" >&2
  exit 1
}

"$engine" image inspect "$base_image" >/dev/null
"$engine" build \
  --build-arg "XORMON_BASE_IMAGE=$base_image" \
  --build-arg "SOURCE_DATE_EPOCH=$source_date_epoch" \
  --build-arg "OPENSTORMON_BUILD_VERSION=2.3.21-osm.1" \
  --file Dockerfile.openstormon \
  --tag "$target_image" \
  .

"$engine" image inspect "$target_image" \
  --format '{{range .Config.Env}}{{println .}}{{end}}' | \
  grep -qx 'OPENSTORMON_DISTRIBUTION=independent'

echo "Built and checked: $target_image"
