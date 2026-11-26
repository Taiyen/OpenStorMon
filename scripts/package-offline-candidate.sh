#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 027

: "${CI_COMMIT_SHA:?Run this script in the GitLab packaging job}"
: "${CI_JOB_ID:?A GitLab job ID is required}"
: "${OPENSTORMON_NAS_ROOT:?Set the mounted NAS root}"
: "${OPENSTORMON_OCI_MIRROR:?Set the internal OCI mirror prefix}"
: "${OPENSTORMON_BUILDKIT_FRONTEND:?Set the digest-pinned internal BuildKit frontend}"
: "${OPENSTORMON_NPM_REGISTRY:?Set the internal npm registry URL}"
: "${OPENSTORMON_CANVAS_BINARY_HOST:?Set the internal canvas binary mirror URL}"

[[ $(git rev-parse HEAD) == "$CI_COMMIT_SHA" && $CI_JOB_ID =~ ^[0-9]+$ ]] || {
  echo "Invalid job ID or the checkout does not match CI_COMMIT_SHA" >&2
  exit 1
}
mountpoint -q -- "$OPENSTORMON_NAS_ROOT" || {
  echo "The configured NAS root is not mounted" >&2
  exit 1
}
[[ $OPENSTORMON_BUILDKIT_FRONTEND == "$OPENSTORMON_OCI_MIRROR/"* &&
   $OPENSTORMON_BUILDKIT_FRONTEND =~ @sha256:[0-9a-f]{64}$ ]] || {
  echo "The Dockerfile frontend must be pinned by digest under the OCI mirror prefix" >&2
  exit 1
}

nas_root=$(realpath -- "$OPENSTORMON_NAS_ROOT")
wheelhouse=$nas_root/dependencies/python
releases=$nas_root/releases
[[ -d $wheelhouse && -d $releases && -w $releases ]]
docker buildx version
docker compose version
docker_platform=$(docker info --format '{{.OSType}}/{{.Architecture}}')
[[ $docker_platform == linux/x86_64 || $docker_platform == linux/amd64 ]] || {
  echo "A dedicated Linux amd64 Docker engine is required" >&2
  exit 1
}
export CONTAINER_ENGINE=docker DOCKER_BUILDKIT=1
work=$(mktemp -d)
staging=
trap 'rm -rf -- "$work"; if [[ -n $staging ]]; then rm -rf -- "$staging"; fi' EXIT
python3 -m venv "$work/venv"
export PATH="$work/venv/bin:$PATH"
export PIP_CONFIG_FILE=/dev/null
unset PIP_FIND_LINKS
python3 -m pip download --no-index --only-binary=:all: --find-links "$wheelhouse" \
  --dest "$work/wheels" -r scripts/requirements-release.txt
python3 -m pip install --no-index --only-binary=:all: --find-links "$work/wheels" \
  -r scripts/requirements-release.txt

python3 scripts/tests/test-release-metadata.py
bash scripts/check-release-readiness.sh
python3 scripts/release-metadata.py --format json > "$work/release-metadata.json"
metadata() {
  python3 -c 'import json, sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1" < "$work/release-metadata.json"
}
version=$(metadata derivative_version)
app_image=$(metadata app_image_tag)
db_image=$(metadata db_image)
db_digest=$(metadata db_digest)
base_image=$(metadata runtime_base_image)
export OPENSTORMON_BASE_IMAGE="$OPENSTORMON_OCI_MIRROR/$base_image"
db_mirror="$OPENSTORMON_OCI_MIRROR/${db_image%:*}@$db_digest"

bash scripts/build-image.sh
docker pull --platform linux/amd64 "$db_mirror"
docker tag "$db_mirror" "$db_image"

destination=$releases/$version-$CI_COMMIT_SHA-job-$CI_JOB_ID
[[ ! -e $destination && ! -L $destination ]]
staging=$(mktemp -d "$releases/.openstormon-$CI_JOB_ID.XXXXXXXX")
bash scripts/package-deployment.sh "$staging"
cp "$work/release-metadata.json" "$staging/"
(
  printf 'base_image=%s\nfrontend_image=%s\ntimescaledb_mirror=%s\n' \
    "$OPENSTORMON_BASE_IMAGE" "$OPENSTORMON_BUILDKIT_FRONTEND" "$db_mirror"
  sha256sum server-nest/package-lock.json ui-react/package-lock.json scripts/requirements-release.txt
  cd "$work/wheels"
  sha256sum -- ./*.whl
) > "$staging/build-inputs.txt"

bundle=openstormon-deployment-$version.tar.gz
app_archive=openstormon-$version-linux-amd64.tar.gz
db_archive=timescaledb-${db_image##*:}-linux-amd64.tar.gz
export_and_reload() {
  local image=$1 archive=$2 expected
  expected=$(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$image")
  [[ $expected == sha256:*' linux/amd64' ]]
  OPENSTORMON_IMAGE="$image" bash scripts/export-offline-image.sh "$staging/$archive"
  docker image rm "$image"
  docker load --input "$staging/$archive"
  [[ $(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$image") == "$expected" ]]
  rm -- "$staging/$archive.sha256"
  printf 'PASS docker load %s %s\n' "$archive" "$expected" >> "$staging/verification.txt"
}
printf 'source_commit=%s\nPASS release metadata and readiness\n' "$CI_COMMIT_SHA" > "$staging/verification.txt"
export_and_reload "$app_image" "$app_archive"
export_and_reload "$db_image" "$db_archive"
(
  cd "$staging"
  gzip -t -- "$bundle"
  printf 'PASS deployment archive gzip check\n' >> verification.txt
  sha256sum -- "$bundle" "$app_archive" "$db_archive" release-metadata.json build-inputs.txt verification.txt > SHA256SUMS
  sha256sum --check --strict SHA256SUMS
)
chmod 0750 -- "$staging"
mv -T --no-clobber -- "$staging" "$destination"
[[ ! -e $staging ]] || { echo "A NAS result already exists for this job" >&2; exit 1; }
staging=

mkdir -p release/gitlab
cp "$destination"/{SHA256SUMS,release-metadata.json,build-inputs.txt,verification.txt} release/gitlab/
printf '%s\n' "$destination" > release/gitlab/NAS-PATH.txt
printf 'NAS package verified and saved: %s\n' "$destination"
