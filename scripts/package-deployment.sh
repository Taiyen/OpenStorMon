#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:-release}
version=$(<VERSION)
epoch=$(git show -s --format=%ct HEAD)
mkdir -p "$output"
output=$(realpath "$output")
staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
name=openstormon-deployment-$version
bundle=$staging/$name
mkdir -p "$bundle/docs"
# Explicit allowlist. A checkout may also contain live runtime volumes and secrets.
for file in .env.example compose.yml install.sh verify.sh backup.sh restore.sh README-DEPLOYMENT.md; do
  install --preserve-timestamps -m "$(stat -c '%a' "deployment/$file")" "deployment/$file" "$bundle/$file"
done
sed -i 's|../docs/upgrade/2.4/UPGRADE-ROLLBACK.md|docs/UPGRADE-ROLLBACK.md|' "$bundle/README-DEPLOYMENT.md"
cp LICENSE COPYRIGHT NOTICE MODIFICATIONS.md PROVENANCE.md THIRD_PARTY_NOTICES.md "$bundle/"
cp docs/upgrade/2.4/{UPGRADE-ROLLBACK.md,TEST-RESULTS.md,UPSTREAM-DELTA.md} "$bundle/docs/"
python3 scripts/release-metadata.py --format json > "$bundle/release-metadata.json"
tar --sort=name --mtime="@$epoch" --owner=0 --group=0 --numeric-owner \
  -C "$staging" -cf - "$name" | gzip -n > "$output/$name.tar.gz"
(
  cd "$output"
  assets=("$name.tar.gz")
  [[ ! -f openstormon.spdx.json ]] || assets+=(openstormon.spdx.json)
  sha256sum "${assets[@]}" > SHA256SUMS
  sha256sum -c --strict SHA256SUMS
)
