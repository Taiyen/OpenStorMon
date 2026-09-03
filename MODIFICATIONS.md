# OpenStorMon modifications

This file marks the material changes made by Taiyen H to the official XorMon
2.3.21 source release.

## 2026-09-03 — 2.3.21-osm.1

- Established the independent OpenStorMon product identity, package metadata,
  UI name, logos, image labels and release naming.
- Added `OpenStorMonPolicy`, activated only by
  `OPENSTORMON_DISTRIBUTION=independent`.
- Kept upstream license parsing and RSA signature verification for every other
  distribution selector.
- Added edition/support metadata and an explicit independent-project notice to
  the application UI.
- Added deterministic build, offline image assembly and verification tooling.
- Added explicit Nest build asset rules and release assertions for mail and
  OIDC templates required at runtime.
- Added a pinned Docker Compose deployment using PostgreSQL 16 and TimescaleDB
  2.29.2, plus install, verify and backup procedures.
- Pre-created the inherited runtime home, PM2 and SSH directories with the
  upstream-documented numeric ownership so the optional SSH-key bind mount
  cannot cause a root-owned parent directory.
- Added CI, release checks, SBOM generation, provenance records and private
  prerelease packaging.

Compatibility identifiers inherited from the upstream runtime and data model,
including `@xormon/*` import aliases, database name `xormon`, runtime account
and paths, migration identifiers and stored setting keys, are intentionally
unchanged to preserve upgrade compatibility.
