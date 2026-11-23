# Test results — OpenStorMon 2.4.30-osm.1

Date: 2026-11-23 Asia/Taipei.

## Candidate code

The checked source revision was [`c402153`](https://github.com/Taiyen/OpenStorMon/commit/c40215351619c55b5d218bb9dfc8a06a741508cd).
The [main CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830752) and the
[release-candidate run](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830724) cover the following checks.

| Check | Result |
| --- | --- |
| Locked backend and frontend dependency installation and production builds | PASS |
| Frontend type check and OpenStorMon identity/assets | PASS locally |
| OpenStorMon core entitlement policy | PASS (3 tests) |
| Metadata validator and Compose .env isolation | PASS (6 and 4 scenarios) |
| Compile upstream Go OTLP Exporter with regenerated protobuf bindings | PASS |
| Build linux/amd64 candidate and fetch pinned PostgreSQL 16 / TimescaleDB image | PASS |
| Clean Compose startup, application HTTPS, non-root Node, active image and DB extension | PASS |
| Authentication success and rejection, trial and no-entitlement Exporter configuration | PASS |
| Backup and clean restore, including SQL and persistent file fixtures | PASS |
| Previous private 2.3.21 image checksum and Docker load | PASS |
| 2.3.21 → candidate migration and rollback to 2.3.21 in a fresh directory | PASS with synthetic fixtures |

See the release-candidate run for the deployment package, SBOM, job logs and artifact retention.
Both [main CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45059772803) and the [candidate run](https://github.com/Taiyen/OpenStorMon/actions/runs/45059772794) later passed including packaging for commit `0f8919c`.
Current artifacts carry the source checkout commit in `release-metadata.json`.
Local package generation from the same Git checkout produced identical archives and verification passed.

## Upstream checks

- All three official archive SHA-256 values matched the downloaded bytes.
  The Docker archive and fixed registry image share the image configuration digest.
  Sizes, checksums and archive/build limits are recorded in [UPSTREAM-DELTA.md](UPSTREAM-DELTA.md).
- The [source comparison](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387252) and
  [official runtime audit](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387348) are separate
  from the candidate tests. The runtime audit used the publisher image.
- The [upstream archive matrix](https://github.com/Taiyen/OpenStorMon/actions/runs/45045659941)
  built the official source backend and frontend. Earlier download attempts
  encountered HTTP 503 and a truncated transfer. Full archive verification was completed separately.

## Pending release acceptance

Real storage devices, live Hitachi Direct and Ops Center collection, enterprise TLS, LDAP/OIDC, live OTLP receipt,
and a disconnected target installation require site acceptance. The automation used
synthetic fixtures. The synthetic rollback restores the old database and files
from the pre-upgrade backup and does not downgrade an upgraded database in place.

Production npm audits after upgrading Handlebars to 4.7.10 reported backend
0 Critical, 12 High, 15 Moderate and 1 Low, and frontend 0 Critical, 3 High and
4 Low. Assess the remaining advisories and scan the full OS/base image before
production approval. [Issue #1](https://github.com/Taiyen/OpenStorMon/issues/1) tracks full third-party runtime redistribution.

Historical 2.3.21 preparation CI passed in [45044396880](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396880).
