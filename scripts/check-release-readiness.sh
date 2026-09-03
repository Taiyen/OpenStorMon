#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo_root"

expected_version='2.3.21-osm.1'
expected_license_sha256='81cbae84a29ce7e770bf2bc7b178e50bda0ce8de6067aba661b0bc7b05b562f8'

[[ $(<VERSION) == "$expected_version" ]] || {
  echo "ERROR: VERSION is not $expected_version" >&2
  exit 1
}

required_files=(
  LICENSE
  COPYRIGHT
  NOTICE
  README.md
  MODIFICATIONS.md
  PROVENANCE.md
  THIRD_PARTY_NOTICES.md
  UPSTREAM.yml
  Dockerfile.openstormon
  deployment/README-DEPLOYMENT.md
  deployment/compose.yml
  server-nest/src/config/entitlement/OpenStorMonPolicy.ts
  server-nest/src/config/entitlement/OpenStorMonPolicy.spec.ts
  server-nest/nest-cli.json
  server-nest/src/mail/templates/alerting-pure.hbs
  server-nest/src/mail/templates/alerting.hbs
  server-nest/src/service/oidc/loginSSO.html
  server-nest/src/service/oidc/userRoles.hbs
  ui-react/public/openstormon-color.svg
  ui-react/public/favicon.svg
)

for required in "${required_files[@]}"; do
  [[ -f "$required" ]] || {
    echo "ERROR: required file is missing: $required" >&2
    exit 1
  }
done

obsolete_files=(
  Dockerfile.internal
  INTERNAL-USE-NOTICE.md
  README-INTERNAL.md
  deployment/SHA256SUMS
  server-nest/src/config/entitlement/InternalUsePolicy.ts
  server-nest/src/config/entitlement/InternalUsePolicy.spec.ts
  ui-react/public/xormon-color.svg
  ui-react/public/favicon.ico
)

for obsolete in "${obsolete_files[@]}"; do
  [[ ! -e "$obsolete" ]] || {
    echo "ERROR: obsolete release file remains: $obsolete" >&2
    exit 1
  }
done

actual_license_sha256=$(sha256sum LICENSE | awk '{print $1}')
[[ "$actual_license_sha256" == "$expected_license_sha256" ]] || {
  echo "ERROR: LICENSE is not the expected verbatim GPLv3 text" >&2
  exit 1
}

grep -Fq 'Copyright (C) 2026 Taiyen H' COPYRIGHT
grep -Fq 'Copyright (C) 2026 Xorux, s.r.o.' COPYRIGHT
grep -Fq 'OPENSTORMON_DISTRIBUTION=independent' README.md
grep -Fq 'OPENSTORMON_DISTRIBUTION=independent' deployment/.env.example
grep -Fq 'XORMON_UID=1001' deployment/.env.example
grep -Fq 'XORMON_GID=1001' deployment/.env.example
grep -Fq 'openstormon:2.3.21-osm.1' deployment/compose.yml
grep -Fq 'timescale/timescaledb:2.29.2-pg16' deployment/compose.yml
grep -Fq 'org.opencontainers.image.licenses="GPL-3.0-or-later"' Dockerfile.openstormon
grep -Fq 'https://github.com/Taiyen/OpenStorMon' Dockerfile.openstormon
grep -Fq -- '--chown=1001:1001' Dockerfile.openstormon
grep -Fq 'RUNTIME_UID = 1001' scripts/assemble-offline-image.py

legacy_terms=(
  'XorMon Internal For'"k"
  '2.3.21-int.'"1"
  'XORMON_DISTRIBUTION=inter'"nal"
  'xormon-inter'"nal"
)

for term in "${legacy_terms[@]}"; do
  if git grep -n -F "$term" -- .; then
    echo "ERROR: obsolete identity remains in tracked files: $term" >&2
    exit 1
  fi
done

bash -n scripts/*.sh deployment/*.sh
PYTHONDONTWRITEBYTECODE=1 python3 -m py_compile \
  scripts/assemble-offline-image.py \
  scripts/fetch-timescaledb-image.py \
  scripts/verify-offline-image.py
node -e "JSON.parse(require('node:fs').readFileSync('server-nest/nest-cli.json'))"
node -e "JSON.parse(require('node:fs').readFileSync('server-nest/package.json'))"
node -e "JSON.parse(require('node:fs').readFileSync('server-nest/package-lock.json'))"
node -e "JSON.parse(require('node:fs').readFileSync('ui-react/package.json'))"
node -e "JSON.parse(require('node:fs').readFileSync('ui-react/package-lock.json'))"
git diff --check

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  cp deployment/.env.example deployment/.env
  trap 'rm -f deployment/.env' EXIT
  docker compose --env-file deployment/.env \
    -f deployment/compose.yml config --quiet
fi

echo "OpenStorMon release readiness checks: passed"
