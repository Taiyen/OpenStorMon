# 2.4.30 upgrade baseline

Checked: 2026-11-23 Asia/Taipei (2026-11-22 UTC).

| Ref | Commit |
| --- | --- |
| Current main / upgrade branch starting point | `94795edc64fc754322b94a7bd3ffef3a7cc3dd73` |
| Clean XorMon 2.3.21 / upstream branch | `7cf9f08ecf4a2b879befefc6bb3495da4c802698` |
| Original OpenStorMon release | `2f83c0e84923ff40f75d24f6f9ecff3033805871` |

The annotated upstream tag was dereferenced through the GitHub Git API and
still identifies the clean import above. No upstream/release tags were modified.

Current product remains `2.3.21-osm.1`. The intended candidate is
`2.4.30-osm.1` only after G1 passes. SourceForge publication alone does not
pass source completeness, build or licensing gates.

## Recovered decisions

The existing plan is
[OpenStorMon-2.4-Upgrade-Execution-Plan-2026-09-22.md](https://chatgpt.com/library?file_id=libfile_39559e5b471c819189427e84ed0a4f6e&account_id=personal).
It was read before changes. Tasks T00–T04 are preparation; G1 precedes
application porting. Retain Linux amd64, single-host Compose, opt-in independent
policy, attribution, offline packaging and PostgreSQL 16 / pinned TimescaleDB
2.29.2. Do not introduce HA, Kubernetes, ARM64 or external AI services.

Relative to the plan's main `e4c1fcb77c80cae76818d404271cad393aaec873`,
current main includes merged PR #2: optional Hitachi Java / Export Tool mounting,
troubleshooting and recovery documentation. Those changes are retained.

## Repository inspection

- No repository-root AGENTS.md in the recursive main tree. A frontend-specific
  nested skill AGENTS.md exists; no frontend changes have been made in this stage.
- main and upstream plus `docs/hitachi-optional-java-export-tool` were present.
- Latest main CI: [38566332346](https://github.com/Taiyen/OpenStorMon/actions/runs/38566332346), success.
- Latest main release workflow: [38566332330](https://github.com/Taiyen/OpenStorMon/actions/runs/38566332330), success; this is not new release acceptance.
- Existing private prerelease: `v2.3.21-osm.1`, with 11 assets.
- Issue #1 remains open: runtime/third-party/corresponding-source licensing review.
  Its open state is not itself a finding of violation.
- Existing CI is GitHub Actions; no GitLab pipeline added.
- Existing release workflow can publish on main and uses `--clobber`.
  This branch does not trigger it; immutable publication changes are T04 pending.
- Existing assembly overlays rebuilt backend/frontend onto the same-version
  official runtime. A 2.4 source / 2.3 runtime combination is prohibited.

## Fork comparison

The clean base to current main comparison contains 16 commits
and 111 changed files (3269 additions,
239 deletions).
The machine-readable [fork change inventory](FORK-CHANGES.json) records every path.
Its disposition is provisional until compared with verified 2.4.30 source.

## Execution environment

The local Windows ARM64 environment has Git 2.55, Node 24.22.1 and Python 3.14.7.
Local GitHub/SourceForge DNS/network access is unavailable; Docker is absent.
Git Bash could not initialize its Windows namespace object. No system security or
network settings were changed. Authorized GitHub APIs and isolated Ubuntu Actions
are used for repository edits and checks. A connector-backed checkout is not
claimed to be a local Git clone.
