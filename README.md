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
