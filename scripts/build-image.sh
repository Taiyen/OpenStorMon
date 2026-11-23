#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${CONTAINER_ENGINE:-docker}
version=$(<VERSION)
base=$(python3 scripts/release-metadata.py --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["runtime_base_image"])')
epoch=$(git show -s --format=%ct HEAD)
"$engine" build --platform linux/amd64 \
  --build-arg "XORMON_BASE_IMAGE=$base" \
  --build-arg "SOURCE_DATE_EPOCH=$epoch" \
  --build-arg "OPENSTORMON_BUILD_VERSION=$version" \
  --file Dockerfile.openstormon --tag "openstormon:$version" .
