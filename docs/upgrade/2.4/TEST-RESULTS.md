# Test results — XorMon 2.4.30 upgrade preparation

Date: 2026-11-23 Asia/Taipei.

## Passed on the 2.3.21 preparation branch

[CI 45044396880](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396880)
ran against branch head `faa46318bd3a83253c9397fb66e98ac42e03a846`
using GitHub's synthetic PR merge checkout.

| Check | Result |
| --- | --- |
| Metadata validation and six mutation/regression cases | PASS |
| .env preservation: existing/absent × success/failure | PASS |
| Existing release-readiness checks | PASS |
| Backend locked dependency installation | PASS |
| Existing OpenStorMon policy suite (3 tests) | PASS |
| Backend production build and runtime-template assertions | PASS |
| Frontend locked dependency installation | PASS |
| Frontend production build and brand/asset assertions | PASS |
| Real Docker Compose config validation using isolated sample env | PASS |

Earlier [CI 45043998259](https://github.com/Taiyen/OpenStorMon/actions/runs/45043998259)
also passed for the T01 commit `3d9d5915397456d35e5cab2960db5e1b8203687e`.
These results validate preparation changes on 2.3.21; they are not 2.4 acceptance.
The three policy unit tests do not demonstrate full authentication/ACL integration.

## Upstream archive verification

- Official publication and source/Docker checksum observation: recorded in UPSTREAM-DELTA.md.
- [Initial audit](https://github.com/Taiyen/OpenStorMon/actions/runs/45043841355): source SHA-256 PASS; later canceled by its 20-minute job limit while obtaining further package evidence.
- [Landing-page download attempt](https://github.com/Taiyen/OpenStorMon/actions/runs/45043998185):
  FAIL, HTTP 503 after SourceForge redirects; no archive was validated and no inventory artifact was produced.
- [Bounded retry using the official download service](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864):
  source SHA-256 PASS (45,193,427 bytes), archive inventory PASS; installer FAIL (curl 18 / truncated transfer), Docker NOT_RUN because the sequential audit stopped.

Transport failure does not prove a missing or incomplete upstream source release.
The source checksum has been matched to downloaded bytes. Installer and Docker verification remain incomplete.

## Not run for 2.4.30

Full source completeness, corresponding-source/third-party license review, image Build/load,
Compose startup, health and login/ACL negative tests, OTel metric export,
dependency/image vulnerability scans, old-data migrations, backup/restore/rollback,
offline installation and real-device/UAT checks are **NOT_RUN**.

No release, tag, merge or production deployment was performed.

## Independent source/runtime checks in progress

[Matrix audit 45045659941](https://github.com/Taiyen/OpenStorMon/actions/runs/45045659941)
separates source, installer and Docker downloads. It uses only checksum-pinned
archive caches; the unpinned installer is not cached. Verified source is extracted
using Python's data filter, checked for backend version 2.4.30, and then built on
a disposable runner with checkout credentials removed. This upstream-only build
is separate from the OpenStorMon port and does not pass G2/G3 by itself.

[Documentation checkpoint CI 45044956786](https://github.com/Taiyen/OpenStorMon/actions/runs/45044956786)
also completed successfully for branch head `50be1bf69dfe0b1f8f156ff7dd964fc198a0e7c0`.


## Candidate 2.4.30-osm.1

- Verified the three SourceForge SHA-256 values against downloaded bytes.
  The Docker archive configuration matches the registry image configuration digest.
- Upstream source backend/frontend build passed in GitHub Actions run 45045659941.
- Reviewed and resolved 17 conflicts against the clean source import. Integration
  branch tree transfer verified in GitHub Actions run 45056633207.
- Local candidate npm ci, backend and frontend production builds, frontend tsc,
  three existing policy tests, six metadata tests, four Compose .env isolation
  scenarios, shell checks and deployment bundle checksums passed.
- [Official pinned runtime audit](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387348)
  passed version, architecture, Node/ABI, non-root Node process and SBOM checks.
  This run used the publisher image.
- Candidate image, clean startup, auth, migration and rollback verification run
  in the read-only release-candidate workflow. Check the corresponding commit's
  job results for actual outcomes and generated artifacts.
- Real device sampling, enterprise TLS, LDAP/OIDC, external Hitachi facilities,
  live OTLP receipt and disconnected target operation require separate acceptance.

Updated production npm audit after the Handlebars patch: backend 0 Critical,
12 High, 15 Moderate and 1 Low; frontend 0 Critical, 3 High and 4 Low.
Risk acceptance for remaining advisories and the full OS/base-image scan are
separate from candidate functional acceptance. The upstream base sets
`NODE_ENV=production`, so the build stage explicitly installs dev dependencies.
The runtime retains its original production dependency set except Handlebars.
