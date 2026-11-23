# 2.4.30 execution plan and gates

Updated 2026-11-23 Asia/Taipei. Target `2.4.30-osm.1`. The previous private prerelease is `2.3.21-osm.1`. This continues the 2026-09-22 upgrade plan.

| Task | Status | Evidence or remaining work |
| --- | --- | --- |
| T00 Baseline | Pass | Verified starting main, original upstream and 111 fork paths. Preserved Hitachi documentation. |
| T01 Environment isolation | Pass | Four Compose environment regression scenarios. |
| T02 Metadata | Partial | Pinned parser, package/lock/Compose/workflow checks and JSON output. Adoption by all consumers is pending. |
| T03 Backup and restore | Pass | Verified checksums, TimescaleDB restore, data/files and running image. |
| T04 Candidate and release separation | Pass | Read-only candidate workflow outputs deployment files, checksums and SBOM. |
| T05 Source G1 | Pass for private integration | All three archives matched official SHA-256. Reviewed source, matching runtime and GPL. Issue #1 covers redistribution. |
| T06 Port | Implemented | Three-way integration retains independent policy, branding and updated upstream behavior. |
| T07 Build G2 | CI pass | Backend, frontend, OTLP compilation, Linux amd64 image and non-root runtime. |
| T08 Upgrade and rollback G3 | CI pass | Clean deployment, upgrade and pre-upgrade restore rehearsed. Site acceptance remains. |
| T09 Documentation/package G4 | Candidate | Deployment and rollback guides and Actions bundle. Validate installation on disconnected target. |
| T10 Review | Merged | PR #3 is on main. Formal release and deployment remain subject to site acceptance and approval. |

See [upstream delta](UPSTREAM-DELTA.md), [test results](TEST-RESULTS.md) and [upgrade/rollback](UPGRADE-ROLLBACK.en.md). Plan site checks for realistic equipment, LDAP/OIDC, enterprise TLS, OTLP and offline loading. Track third-party distribution in Issue #1.

## Metadata

```bash
python3 -m pip install -r scripts/requirements-release.txt
python3 scripts/tests/test-release-metadata.py
python3 scripts/release-metadata.py
python3 scripts/release-metadata.py --format json
```

Schema version 1 reports version, source hash, image, database pin, checkout commit and timestamp without loading deployment `.env`. PR CI can use GitHub's synthetic merge commit. A fixed timestamp and valid metadata are inputs to reproducibility.

## Production and rollback

Retain the deployed version until site and risk reviews pass. Before cutover, keep a matching database, files, environment and `APP_SECRET` backup together with the old image. Rehearse the restore independently. Record the pre-upgrade recovery point and decide how to handle later data. Keep the original source and versions of external Hitachi Direct tools with the recovery evidence.
