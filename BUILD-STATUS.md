# Build and verification status

Release candidate: `OpenStorMon 2.3.21-osm.1`

This file distinguishes source-level verification performed in the development
workspace from the live container acceptance performed by GitHub Actions. The
release is not considered publishable until the `release` workflow completes
all gates and attaches its generated verification report.

## Source and local verification

The following checks were completed against the OpenStorMon source tree on
2026-09-03:

- the imported XorMon 2.3.21 source was matched to the official SHA-512 record;
- the root `LICENSE` is the unmodified GNU GPL version 3 text;
- original XorMon/Xorux notices remain present;
- the OpenStorMon policy unit suite passes (3 tests);
- the backend TypeScript/NestJS production build passes;
- the frontend TypeScript/Vite production build passes;
- the compiled policy and OpenStorMon UI identity assertions pass;
- Python packaging tools compile, shell scripts pass syntax checks, and the
  Compose file renders successfully when Docker Compose is available;
- the legacy internal-build identity is absent from active release files.

The deterministic build timestamp for this release is
`2026-09-02T00:00:00Z` (`SOURCE_DATE_EPOCH=1788307200`).

## Release workflow gates

The private GitHub `release` workflow independently performs all source builds
and tests above, and then must also complete these live checks:

1. Verify the official XorMon 2.3.21 runtime archive SHA-512.
2. Assemble and fully validate the OpenStorMon Docker/OCI archive.
3. Load the OpenStorMon image into a real Docker daemon.
4. Fetch the pinned linux/amd64 TimescaleDB image and verify both recorded
   upstream digests.
5. Start both images through the delivered Docker Compose configuration.
6. Verify PostgreSQL 16, TimescaleDB 2.29.2, the `timescale` feature set, the
   OpenStorMon selector and the HTTPS endpoint.
7. Generate SPDX JSON SBOMs, third-party notices, image inspection records,
   checksums and a workflow-specific verification report.
8. Create a private GitHub prerelease only after every preceding gate succeeds.

This development workspace does not provide a Docker daemon, so it cannot
truthfully substitute for gates 3–6. The release workflow run and its
`VERIFICATION-REPORT.md` asset are the authoritative live-container record.

## Upstream dependency audit snapshot

The unmodified XorMon 2.3.21 npm lock files produced the following production
dependency audit totals on 2026-09-01:

| Component | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Backend | 1 | 20 | 8 | 1 | 30 |
| Frontend | 0 | 7 | 2 | 0 | 9 |

These are inherited dependency findings, not dependencies introduced by the
OpenStorMon policy. They still require reachability analysis, upgrade testing
and explicit risk acceptance before production use. No automatic `npm audit
fix` is applied to a release build.

## Pinned artifacts

| Component | Required identity |
| --- | --- |
| Official runtime | SHA-512 `a6e46e14eaccdc9146b96d0f8186bd1be70973a6a61836fbd12dcc9342320f4b7d0833fcbac4f3a84e010ca736138bfb73b454f104f564fdf18a8229a3bcd169` |
| TimescaleDB index | `sha256:289d55704b1b3ee8263cd3805c6930f9cd54506835a8f19f9b85dad17d5c5a8a` |
| TimescaleDB linux/amd64 manifest | `sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef` |

Final archive sizes and SHA-256 values are generated during the successful
release run and recorded in the attached `SHA256SUMS`; they are intentionally
not predicted in source control.
