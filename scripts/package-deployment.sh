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
for file in .env.example compose.yml install.sh verify.sh backup.sh restore.sh README-DEPLOYMENT.md README-DEPLOYMENT.en.md HITACHI-VSP.md; do
  install --preserve-timestamps -m "$(stat -c '%a' "deployment/$file")" "deployment/$file" "$bundle/$file"
done
# Keep deployment links usable after flattening the source tree into the bundle.
sed -i 's|../docs/upgrade/2.4/UPGRADE-ROLLBACK|docs/UPGRADE-ROLLBACK|g; s|../docs/OPERATIONS-RUNBOOK|docs/OPERATIONS-RUNBOOK|g' "$bundle"/README-DEPLOYMENT*.md
cp LICENSE COPYRIGHT NOTICE MODIFICATIONS.md PROVENANCE.md THIRD_PARTY_NOTICES.md "$bundle/"
cp docs/OPERATIONS-RUNBOOK{,.en}.md "$bundle/docs/"
cp docs/upgrade/2.4/{UPGRADE-ROLLBACK,UPGRADE-ROLLBACK.en,TEST-RESULTS,TEST-RESULTS.zh-TW,UPSTREAM-DELTA,UPSTREAM-DELTA.zh-TW}.md "$bundle/docs/"
cp docs/upgrade/2.4/FORK-CHANGES.json "$bundle/docs/"
sed -i 's|../../../deployment/HITACHI-VSP.md|../HITACHI-VSP.md|g' "$bundle"/docs/UPSTREAM-DELTA*.md
sed -i 's|upgrade/2.4/UPGRADE-ROLLBACK|UPGRADE-ROLLBACK|g; s|../deployment/|../|g' "$bundle"/docs/OPERATIONS-RUNBOOK*.md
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
