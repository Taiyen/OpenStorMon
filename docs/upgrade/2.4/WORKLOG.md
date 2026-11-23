# Work log — XorMon 2.4.30

## 2026-11-23 Asia/Taipei — recovery and preparation

Branch: `upgrade/xormon-2.4.30`; PR: [#3](https://github.com/Taiyen/OpenStorMon/pull/3).

1. Recovered the original 2026-09-22 upgrade plan and inspected repository
   metadata, README, source tree, branches, baseline tags, comparison, workflows,
   recent runs, prerelease assets and issues/PRs.
2. Pinned main at `94795edc64fc754322b94a7bd3ffef3a7cc3dd73`.
   Preserved merged Hitachi PR #2 and all 111 fork change paths.
3. Independently inspected official release notes and SourceForge UI.
   2.4.30 is publicly listed as latest; source/installer/Docker dated 2026-11-12.
   Recorded source/Docker SHA-256 from View details. Installer official hash
   remains missing.
4. Commit `8a173c4bdf50bdd267b3dfeb5432f5449819d269`:
   added read-only archive audit and Actions workflow.
5. Commit `3d9d5915397456d35e5cab2960db5e1b8203687e`:
   isolated sample Compose validation and added four .env regression scenarios.
   Full existing CI passed.
6. Commit `faa46318bd3a83253c9397fb66e98ac42e03a846`:
   added pinned PyYAML parser, metadata validator/JSON output, six regression
   tests; replaced failed SourceForge landing-page download with bounded curl
   retries on the official download service. Full preparation CI passed.
7. Local Windows environment lost connectivity during work. Repository changes
   and evidence remain committed remotely; Actions continues independently.
   No uncommitted user checkout was overwritten; no local Git clone is claimed.

See TEST-RESULTS.md for exact runs and limitations. The audit workflow's JSON
artifacts have 30-day retention; durable conclusions belong in these documents.

## Scope of the 2.3.21 preparation checkpoint

Application version, policy/parser/signature paths, branding, compatibility
identifiers, database pins and product architecture remain at the existing
2.3.21 baseline. Only preparation tooling/CI and upgrade records changed.

## Next step recorded at the 2.3.21 checkpoint

Read the bounded archive audit result; obtain any missing official hash and
bytes. G1 must pass before a clean upstream import and application port.
Do not treat green preparation CI as a completed 2.4 upgrade.

## Verified source checkpoint

- Initial and bounded audits both matched the 2.4.30 source SHA-256.
- Source size: 45,193,427 bytes; backend version 2.4.30; root COPYRIGHT GPLv3-or-later.
- New frontend build wrapper and backend process manager identified; no runtime
  compatibility claim is made.
- Installer truncated with curl exit 18; sequential Docker audit was NOT_RUN.
- Commit `c2fb35b4fdaae3ac5afbd4834d7117f5e649f4e4` separates all three
  package audits, adds checksum-only caches, safe source extraction and isolated
  upstream builds. Follow-up run: 45045659941.
- Source evidence artifact: [14763144166](https://github.com/Taiyen/OpenStorMon/actions/runs/45044396864/artifacts/14763144166);
  expires 2026-12-23 Asia/Taipei. Durable source conclusions are recorded above.


## Candidate integration, 2026-11-23 Asia/Taipei

- Verified full SourceForge source, installer and Docker archive SHA-256.
- Inspected the installer version and confirmed the Docker image config
  digest matches the fixed official registry image config.
- Imported XorMon 2.4.30 as clean Git commit
  `e14e77173f8c18f22dcbda30b2e806f778cd0bd5`, then integrated the derivative.
- Rebuilt app source and prepared deployment files with non-root/DB checks and
  consistent portable backup/restore. Added 2.3.21 migration and rollback rehearsal.
- Final verification is done by the read-only candidate workflows. Production
  acceptance and runtime redistribution review are tracked separately.

- Candidate code `c40215351619c55b5d218bb9dfc8a06a741508cd` passed [main CI](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830752), clean deployment, and the previous-version migration and rollback checks in the [candidate run](https://github.com/Taiyen/OpenStorMon/actions/runs/45058830724).
