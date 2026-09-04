# Changelog

## Unreleased

- Recorded the successful `v2.3.21-osm.1` CI, release workflow and private
  prerelease result without moving the published tag.
- Added a documentation index, release acceptance record, enterprise acceptance
  checklist, user guide and operations runbook for internal deployment and
  handover.

## 2.3.21-osm.1 - 2026-09-03

- Established the independent OpenStorMon identity on the unmodified XorMon
  2.3.21 source release.
- Added an opt-in OpenStorMon entitlement policy selected only by
  `OPENSTORMON_DISTRIBUTION=independent`.
- Preserved the upstream license parser and RSA signature verification path for
  every runtime that does not explicitly select the independent distribution.
- Added OpenStorMon edition metadata and independent/no-official-support notices.
- Added unit tests, reproducible container build files, pinned offline deployment
  configuration, and enterprise operations documentation.
- Pinned the database runtime to `timescale/timescaledb:2.29.2-pg16`, matching the
  PostgreSQL 16 family in XorMon's official Docker instructions.
- Added original-notice preservation, modification records, provenance,
  third-party notices, SBOM generation and a private prerelease workflow.
