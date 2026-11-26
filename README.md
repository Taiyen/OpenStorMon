# OpenStorMon

[正體中文（台灣）](README.zh-TW.md) · [Documentation in both languages](docs/DOCUMENTATION-LANGUAGES.md)

OpenStorMon is an independently maintained modified version of XorMon. This
release is based on the official XorMon 2.4.30 source and runtime and is
maintained by Taiyen H. It is not an official XorMon or Xorux release and does
not include official Xorux support.

OpenStorMon and the corresponding XorMon-derived source are distributed under
the GNU General Public License version 3 or, at your option, any later version
(`GPL-3.0-or-later`). The original copyright, authorship and license notices are
retained. See [LICENSE](LICENSE), [COPYRIGHT](COPYRIGHT), [NOTICE](NOTICE), and
[MODIFICATIONS.md](MODIFICATIONS.md).

The names XorMon and Xorux identify the upstream project and its owner. They are
used only where necessary for attribution, provenance, compatibility and
historical references.

## Release baseline

| Component | Version |
| --- | --- |
| OpenStorMon candidate | `2.4.30-osm.1` |
| XorMon upstream source/runtime | `2.4.30` |
| TimescaleDB companion image | `2.29.2-pg16` |
| PostgreSQL family | `16` |

The TimescaleDB image is a separate third-party work and keeps its own name,
copyright and license terms. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Release status

`v2.3.21-osm.1` passed the complete CI and release workflows on 2026-09-04 and
was published as a private prerelease with the required offline images,
deployment bundle, source archive, SBOMs, provenance records and checksums.

This is a successful engineering release, but it remains a prerelease until the
target enterprise environment completes device collection, access-control,
backup/restore, capacity and operational acceptance. See the
[release verification record](docs/RELEASE-ACCEPTANCE-2.3.21-osm.1.md).

## Distribution policy

The OpenStorMon policy is deliberately opt-in. It is active only when the
runtime contains:

```text
OPENSTORMON_DISTRIBUTION=independent
```

When the selector is absent or has another value, the original XorMon license
parsing and RSA verification path remains in use.

## Build

On a networked Linux amd64 build host with Docker BuildKit, Node build stages
use the same fixed upstream image and Node ABI as the runtime. Run from Git:

```bash
python3 -m pip install -r scripts/requirements-release.txt
bash scripts/build-image.sh
bash scripts/package-deployment.sh release
```

See [the deployment guide](deployment/README-DEPLOYMENT.md) for image transfer,
TLS, upgrade and recovery. The candidate workflow builds and validates in an
isolated runner. The current private prerelease is still `v2.3.21-osm.1`.

### Internal GitLab packaging

Start **Run pipeline** on an approved protected branch after running **CI Lint**
on the target GitLab. The `openstormon-linux-amd64` tag selects a dedicated Linux
amd64 Shell Runner with Bash, Git, Node.js 24, Python with `venv`, Docker BuildKit
with Buildx and Compose, and standard GNU tools. Use its isolated Docker engine
for this project. The job removes and reloads the two deployment image tags
during verification. Restrict the Runner and build containers to approved
internal endpoints. Configure the Runner, Docker and Node to trust their TLS
certificates, and give the build read access to the dependency mirrors.

| GitLab project variable | Internal binding |
| --- | --- |
| `OPENSTORMON_NAS_ROOT` | Mounted NAS root with read-only `dependencies/python/` and writable `releases/`. Grant the delivery team read access to completed directories. |
| `OPENSTORMON_OCI_MIRROR` | Registry prefix without scheme or trailing slash. Import `xorux/xormon-ng` and `timescale/timescaledb` under their original repository paths, preserving the digests in [UPSTREAM.yml](UPSTREAM.yml). |
| `OPENSTORMON_BUILDKIT_FRONTEND` | Approved amd64 Dockerfile frontend from the internal OCI mirror, pinned by digest. |
| `OPENSTORMON_NPM_REGISTRY` | Internal HTTPS npm registry serving the packages in both lockfiles for Linux amd64, with their original integrity values. |
| `OPENSTORMON_CANVAS_BINARY_HOST` | Internal HTTPS base URL for the Canvas binary release assets, preserving the upstream `v<version>/<archive>` path. Use the Linux amd64 prebuild that matches the build image's libc. |

Prepare the pinned PyYAML wheel from
[`scripts/requirements-release.txt`](scripts/requirements-release.txt) in the NAS
wheelhouse. Record the approved source, version and SHA-256 or OCI digest for
each imported dependency. Keep actual endpoints and credentials in the internal
environment. Configure the mirrors for trusted reads without putting credentials
in the build URLs. Validate the first run with public egress blocked and a fresh
Docker build cache.

The job builds from the selected commit, creates the deployment bundle, and
reloads both exported images to verify their IDs and platform. It publishes the
bundle, archives, SHA-256 manifest, source metadata and verification report to a
NAS directory named for the version, full commit and job ID. GitLab retains the
NAS path and small metadata files. From that NAS directory, run
`sha256sum --check --strict SHA256SUMS` after retrieval. This phase covers manual
packaging and image reload. Compose deployment acceptance and tag-triggered
publication are separate steps.

## Deployment

The supported packaging in this repository is Docker Compose. Start with
[deployment/README-DEPLOYMENT.md](deployment/README-DEPLOYMENT.md). Kubernetes
manifests are not included in this release.

## Documentation

The [documentation index](docs/README.md) links the release verification record,
offline deployment guide, enterprise acceptance checklist, user guide and
operations runbook. The published `v2.3.21-osm.1` tag records the original release. For 2.4, see the
[upgrade and rollback guide](docs/upgrade/2.4/UPGRADE-ROLLBACK.en.md) and
[Hitachi access methods](deployment/HITACHI-VSP.md).

## Source and release records

- [PROVENANCE.md](PROVENANCE.md) records exact upstream artifacts and hashes.
- [MODIFICATIONS.md](MODIFICATIONS.md) identifies the material modifications.
- [BUILD-STATUS.md](BUILD-STATUS.md) records what was and was not verified.
- GitHub Releases hold the offline container archives, SBOMs and checksums.

## License

OpenStorMon is a modified version of XorMon and is distributed under the GNU
General Public License version 3 or later.

The original copyright and license notices included with XorMon remain
applicable to their respective source code. OpenStorMon is an independent
project and is not an official release of XorMon.

See [LICENSE](LICENSE) for the complete license terms.
