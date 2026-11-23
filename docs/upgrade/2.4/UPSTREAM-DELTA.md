# XorMon 2.4 upstream delta and integration decisions

Checked: 2026-11-23 Asia/Taipei. Application port status: **CANDIDATE IMPLEMENTED**.
Earlier checkpoint rows are followed by the verified materials and resolution below.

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
| xormon-ng-2.4.30.tar.gz | 253.7 MB | `1ea31a7b9cdc28520bca26f816c60b717f3db7d763dfcd8a6c557b474e2df500` |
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

## Verified official release materials

Checked 2026-11-23 Asia/Taipei. All three archives were downloaded in HTTP byte
ranges, checked for exact size and matched to the SHA-256 from the SourceForge
file list. SourceForge's latest downloadable installer and the official Docker
Hub latest manifest both resolve to 2.4.30. Docker Hub also lists 2.4.14 for
linux/amd64, independent of the SourceForge package history.

| Package | Bytes | SHA-256 | Inspection |
| --- | ---: | --- | --- |
| Source | 45,193,427 | `5c52ef0a2124eff5801eca8fffffb14989b272dbf44e3baebc9d3f00fa1dac90` | Source, internal version, lockfiles, frontend build wrapper, Go modules, COPYRIGHT |
| Installer | 253,677,293 | `1ea31a7b9cdc28520bca26f816c60b717f3db7d763dfcd8a6c557b474e2df500` | Native installation layout, internal version 2.4.30, built backend/client, dependency files and licenses.txt |
| Docker | 483,290,438 | `8f4f1297d5bf3df61c7df8db4a0926f5de54318af1d096d16a75c7d57e3848ad` | Linux amd64, 33 layers, /startup.sh, config digest matches official registry |

Archive and registry image configuration SHA-256 is
`81095afd5486c0cb462944adf0665e6fbedcc5fecde2343b2189c972c1ff07fc`.
The separately verified registry manifest digest in UPSTREAM.yml is
`sha256:7b7a0960e5476fd5b01b049c78a5fc98e63056ab3798d88e2c2be32cac5589c5`.
Fixed runtime Node is 24.22.3, native modules ABI 137.

## Hitachi VSP collection in 2.4.30

The 2.4 series adds an Ops Center Analyzer option. The collector and connection test dispatch to `OpsCenter.pm` for `accessMethod=opsCenter`; the Direct route still dispatches to `VSPG.pm`, and the UI still requires `Export Tool home` for Direct. Ops Center collects performance and configuration through APIs and requires no Java, Export Tool or CCI installation in OpenStorMon. The 2.4.30 release notes describe a volume-based fallback for unavailable HBAS performance on the Ops Center route. Physical equipment and a live Direct-to-Ops Center cutover still require site acceptance. See [the bilingual Hitachi deployment guide](../../../deployment/HITACHI-VSP.md).

## Three-way resolution

Base is the clean 2.3.21 tag, fork is the starting main and upstream is the
verified 2.4.30 source tree. The comparison yielded 60 fork-only changes,
4,924 upstream-only changes, 34 clean text merges and 17 text conflicts.
The clean imported tree is the second parent of the integration commit.
The GitHub [inventory](https://github.com/Taiyen/OpenStorMon/actions/runs/45046387252)
has per-path classifications. Resolutions in the candidate include:

- Restore derivative package names and versions using upstream lockfile dependency versions.
- Keep the upstream process manager, alias changes, SSO popup handling, Grafana
  implementation, CSV request data model, LDAP form and new alert model.
  Reapply derivative labels, logos, OIDC/Nest template packaging and author notices.
- Preserve signed license parsing and the opt-in independent policy for existing
  core/API features. OTel's configuration and exporter queries use upstream
  entitlement. The XBot licensed-state decision likewise uses upstream entitlement.
- Use same-digest multi-stage Docker build. Keep upstream entrypoint and recreate
  SSH directory ownership. Verify actual process UID and database state.
- Hold real OTLP destinations, optional Java/Export Tool, LDAP/OIDC, production
  TLS and equipment sampling for target environment acceptance.

The GPL license text matches the prior source and COPYRIGHT retains the Xorux
GPL-3.0-or-later grant. The source includes TypeScript/React, Python components,
Go collectors and Go OTel exporter source. The registry's installed Node/Python
dependencies, app licenses, and inherited OS/vendored materials were inventoried.
Full byte-identical reconstruction of the publisher's base image is outside
the verified scope: the published source archive does not include a complete
top-level publisher Docker build recipe and pinned OS build inputs. The
derivative Dockerfile and locked dependencies rebuild the backend/client
against the pinned official image. The upstream installer licenses and registry
SBOM provide review inputs, and mixed-license redistribution remains open in
Issue #1. Candidate CI packages deployment files and reports for this private PR.

The 2.4.30 source archive omits generated Go protobuf bindings under
`server-nest/src/otel-exporter/internal/otlppb`. A direct Go build fails
with unresolved package imports. The original `.proto` definitions are present.
`scripts/build-otel-exporter.sh` generates bindings in an isolated directory
using the pinned protobuf Go plugin and recorded protoc version before building.
