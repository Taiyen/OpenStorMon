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
- [Initial audit](https://github.com/Taiyen/OpenStorMon/actions/runs/45043841355): result pending at this checkpoint.
- [Landing-page download attempt](https://github.com/Taiyen/OpenStorMon/actions/runs/45043998185):
  FAIL, HTTP 503 after SourceForge redirects; no archive was validated and no inventory artifact was produced.
- [Bounded retry using the official download service](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864):
  running at this checkpoint; no PASS is claimed.

Transport failure does not prove a missing or incomplete upstream source release.
Publisher checksum observations have not yet been matched to downloaded bytes.

## Not run for 2.4.30

Source build/completeness, corresponding-source/license review, image Build/load,
Compose startup, health and login/ACL negative tests, OTel metric export,
dependency/image vulnerability scans, old-data migrations, backup/restore/rollback,
offline installation and real-device/UAT checks are **NOT_RUN**.

No release, tag, merge or production deployment was performed.
