# XorMon 2.4 upstream delta and integration decisions

Checked: 2026-11-23 Asia/Taipei. Application port status: **NOT_STARTED**.
This is a review checklist until the archive audit and source review pass G1.

## Public release relationship

The [official release notes](https://xormon.com/note240.php) have sections for
2.4.0, 2.4.11 and 2.4.30. The SourceForge
[2.40 directory](https://sourceforge.net/projects/xormon/files/xormon-ng/2.40/)
displayed seven files: source/installer pairs for 2.4.0 (2026-10-14) and 2.4.11
(2026-10-20), plus source/installer/Docker packages for 2.4.30 (2026-11-12).
Its Latest Version link identified 2.4.30. No newer public release was observed
on these two checked surfaces. This is not evidence that every intervening
number was publicly released.

| Artifact | Displayed size | Official SHA-256 observed in SourceForge View details |
| --- | --- | --- |
| xormon-ng-2.4.30-source.tar.gz | 45.2 MB | `5c52ef0a2124eff5801eca8fffffb14989b272dbf44e3baebc9d3f00fa1dac90` |
| xormon-ng-2.4.30.tar.gz | 253.7 MB | NOT_OBTAINED |
| xormon-ng-docker-2.4.30.tar.gz | 483.3 MB | `8f4f1297d5bf3df61c7df8db4a0926f5de54318af1d096d16a75c7d57e3848ad` |

These are publisher-hosted checksum observations, not cryptographic signatures.
Actual downloaded-byte verification is recorded separately in TEST-RESULTS.md.

## Required integration reviews

| Area | Public upstream claim / existing fork | Disposition |
| --- | --- | --- |
| OTel | 2.4 introduces OTLP/HTTP export; .11 fixes server selection; .30 adds tags | Inspect implementation, metric names/units/labels/timestamps, cardinality, authorization and sink failure behavior before port |
| OTel terms | [Official exporter documentation](https://xormon.com/OpenTelemetry-monitoring.php) says trial/support customers | Determine which actual source/components and terms apply. A commercial feature selector alone does not establish a separate copyright license or override a GPL grant. Do not infer permission/restriction from marketing text alone |
| Containers | .11 removes privileged requirement and documents non-root / random UID | Existing Compose already lacks privileged mode. Inspect .30 config/entrypoint, UID 1001, HOME, PM2/SSH/files and bind ownership. Test explicit and random UIDs separately |
| Security | .30 notes a Node.js runtime security fix | Inspect actual Node version/image components and fresh scans; release-note text is not proof of the assembled fork's patch status |
| Data | Oracle sampling changes; NetApp/PowerStore and Hyper-V changes | Review migrations, queries, retained units and collection impact; real-device acceptance remains separate |
| Authentication | Existing policy is opt-in, retains upstream RSA path otherwise | Preserve selector semantics and original parser; negative ACL/session/API-key tests required |
| Branding | Frontend, mail, reports and support notices | Preserve independent identity and upstream attribution; no replacement of internal compatibility names |
| Build | Fork fixes Nest mail/OIDC template copying | Preserve unless upstream provides a verified equivalent |
| Runtime | Fork overlays dist/client on matching official runtime | Re-evaluate dependencies, ABI, deletion/whiteouts and microservices; never combine .30 source with 2.3 runtime |
| DB | PG16 / TimescaleDB 2.29.2 pinned by existing plan | Preserve pending source compatibility proof; no major DB change authorized |
| Operations | Existing Hitachi optional runtime docs, offline deployment and backup | Preserve; backup/restore gaps in original plan remain T03 work |
| Distribution | GPL notices plus mixed third-party runtime | Retain original notices, mark changes and review corresponding-source/build inputs and each redistributed component |

## Three-way comparison

Base and fork are pinned in BASELINE.md. FORK-CHANGES.json lists all 111 changed
paths and provisional dispositions. **The upstream-to-base and conflict columns
cannot be completed before verified 2.4.30 contents are available.**
No file is declared superseded or conflict-free from release notes alone.

## G1 decision rule

Unblock `BLOCKED_UPSTREAM_RELEASE` only for the publication subcondition when
formal package evidence is confirmed. G1 additionally requires matching trusted
hashes, internal versions, source completeness, compatible runtime and licenses.
Use a more specific blocker for missing evidence; do not report the package as
unreleased merely because local downloads or builds fail.

G2/G3 remain NOT_RUN for 2.4 until G1 passes. No new image, release or production
deployment is implied by the audit workflow succeeding.

## Verified source package checkpoint

[Audit 45044396864](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864)
downloaded **45,193,427 bytes** of the source archive and matched its SHA-256 to
the publisher value above. The earlier initial audit independently matched the
same source hash. Archive member inventories and package/license excerpts were
generated; the source was not yet compiled in those runs.

Observed in the checksum-verified archive:

- `server-nest/package.json`: internal version `2.4.30`, Node `>=24`.
- `ui-react/package.json`: upstream package version `0.1.0`; this boilerplate
  field is not taken as the effective application release version.
- Root `COPYRIGHT`: Xorux attribution and GPL version 3 or later.
  This is positive source-license evidence, not a complete third-party runtime review.
- Frontend build now invokes `node scripts/build.js`; the old direct Vite
  invocation cannot be assumed equivalent without checking the new script.
- Backend startup uses `dist/process-manager/index.js` and
  `dist/process-manager/cli.js` instead of the old PM2 commands.
  Its `start:runtime` sets `XORMON_LOG_STDOUT=1`.

The installer transfer then failed with curl exit **18**: connection closed
with **248,482,114 bytes remaining**. The Docker package was not reached in that
sequential audit. This is a transport failure, not evidence of incomplete source.

The follow-up matrix audit validates packages independently and attempts an
isolated build of the verified upstream source. Matching runtime, full source
completeness, third-party obligations and application port remain pending.
