# OpenStorMon 2.3.21-osm.1 release verification

On 2026-09-04 Asia/Taipei, CI and the release workflow passed and published the tag, private prerelease, offline images and evidence. Enterprise acceptance remains subject to the [site checklist](ENTERPRISE-ACCEPTANCE-CHECKLIST.en.md).

| Identifier | Value |
| --- | --- |
| OpenStorMon | `2.3.21-osm.1` |
| Upstream | XorMon 2.3.21 |
| Commit | `2f83c0e84923ff40f75d24f6f9ecff3033805871` |
| CI | [#8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434048), passed at 08:16:15 |
| Release workflow | [#8](https://github.com/Taiyen/OpenStorMon/actions/runs/33820434028), passed at 08:32:01 |
| Tag and assets | [v2.3.21-osm.1](https://github.com/Taiyen/OpenStorMon/releases/tag/v2.3.21-osm.1), private access required |

Passed checks cover policy tests, NestJS/Vite builds, compiled policy and identity, runtime templates, official Runtime SHA-512, application OCI/Docker image assembly and load, TimescaleDB pins and image load, real Compose launch, PG16/TimescaleDB 2.29.2 with the `timescale` feature set, independent mode, HTTPS, SBOM/provenance/licenses/checksums and the release upload.

## Release assets

- `openstormon-2.3.21-osm.1-linux-amd64.tar.gz`
- `openstormon-2.3.21-osm.1-linux-amd64.spdx.json`
- `openstormon-2.3.21-osm.1-provenance.json`
- `openstormon-deployment-2.3.21-osm.1.tar.gz`
- `openstormon-source-2.3.21-osm.1.tar.gz`
- `openstormon-third-party-licenses-2.3.21-osm.1.txt`
- `timescaledb-2.29.2-pg16-linux-amd64.tar.xz`
- `timescaledb-2.29.2-pg16-linux-amd64.spdx.json`
- `timescaledb-2.29.2-pg16-provenance.json`
- `SHA256SUMS`
- `VERIFICATION-REPORT.md`

Use assets from the same release and run `sha256sum -c SHA256SUMS` at both ends of the transfer.

## Site acceptance

Validate organizational accounts and credentials; representative live devices and collection; ACL, groups and API keys; alert delivery, reporting, export, Topology, CMDB and Change Tracker; production TLS, DNS, proxy, monitoring, logging, backup and change management; DB and files restoration; and capacity against real load. Approval remains pending until the responsible organization signs off.

This verification record was written after the tag was published. Keep the original tag immutable and use a new version and release workflow when changes require new release assets.
