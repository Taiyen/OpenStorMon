#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

engine=${CONTAINER_ENGINE:-docker}
image=${OPENSTORMON_IMAGE:-openstormon:2.4.30-osm.1}
output=${1:-openstormon-2.4.30-osm.1-linux-amd64.tar.gz}

command -v "$engine" >/dev/null 2>&1 || {
  echo "ERROR: container engine not found: $engine" >&2
  exit 1
}

"$engine" image inspect "$image" >/dev/null
"$engine" save "$image" | gzip -n -9 > "$output"
sha256sum "$output" > "$output.sha256"
echo "Created: $output"
