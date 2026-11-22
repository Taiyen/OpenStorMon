# OpenStorMon source and image provenance

Candidate `2.4.30-osm.1` uses the official 2026-11-12 XorMon 2.4.30 archive.
See `UPSTREAM.yml` and `docs/upgrade/2.4/UPSTREAM-DELTA.md` for SHA-256 and
the separate registry manifest digest. The source archive checksum was matched
before import. The Git merge parent records the unmodified source import.

The Dockerfile pins the official Linux amd64 runtime by its registry digest
and replaces the rebuilt backend and frontend plus the derivative metadata.
The container retains upstream collectors, interpreter dependencies and
entrypoint. It requires that registry base and the upstream npm lockfiles.
A matching upstream image is required for future rebuilds.
TimescaleDB remains a separate image at its pinned PostgreSQL 16 digest.
The Dockerfile and lockfiles describe the derivative build, while the upstream
publisher's complete image production recipes are outside this checkout.

Previous provenance remains at the `v2.3.21-osm.1` Git tag.
