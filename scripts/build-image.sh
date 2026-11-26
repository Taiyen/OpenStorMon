#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${CONTAINER_ENGINE:-docker}
version=$(<VERSION)
base=$(python3 scripts/release-metadata.py --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["runtime_base_image"])')
epoch=$(git show -s --format=%ct HEAD)
args=()
if [[ -n ${OPENSTORMON_BASE_IMAGE:-} ]]; then
  base=$OPENSTORMON_BASE_IMAGE
fi
if [[ -n ${OPENSTORMON_BUILDKIT_FRONTEND:-} ]]; then
  args+=(--build-arg "BUILDKIT_SYNTAX=$OPENSTORMON_BUILDKIT_FRONTEND")
fi
if [[ -n ${OPENSTORMON_NPM_REGISTRY:-} ]]; then
  args+=(--no-cache --build-arg "OPENSTORMON_NPM_REGISTRY=$OPENSTORMON_NPM_REGISTRY")
fi
if [[ -n ${OPENSTORMON_CANVAS_BINARY_HOST:-} ]]; then
  args+=(--build-arg "OPENSTORMON_CANVAS_BINARY_HOST=$OPENSTORMON_CANVAS_BINARY_HOST")
fi
"$engine" build --platform linux/amd64 "${args[@]}" \
  --build-arg "XORMON_BASE_IMAGE=$base" \
  --build-arg "SOURCE_DATE_EPOCH=$epoch" \
  --build-arg "OPENSTORMON_BUILD_VERSION=$version" \
  --file Dockerfile.openstormon --tag "openstormon:$version" .
