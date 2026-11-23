# OpenStorMon 2.3.21-osm.1

Taiyen H maintains this independent modification of the official XorMon 2.3.21 release. Xorux provides official support separately.

## Prerelease contents

- Offline Linux amd64 images for OpenStorMon and `timescale/timescaledb:2.29.2-pg16`.
- Docker Compose deployment bundle and Traditional Chinese instructions.
- Full source archive for this release commit and SPDX JSON SBOMs for both images.
- Frontend dependency notices, image provenance, verification report and `SHA256SUMS`.

TimescaleDB retains its original name and license. The fixed `2.29.2-pg16` image keeps PostgreSQL 16 and makes the chosen version explicit for future builds.

## Deployment

1. Download the assets from the same release and run `sha256sum -c SHA256SUMS`.
2. Load both offline images with `docker load -i`.
3. Extract `openstormon-deployment-2.3.21-osm.1.tar.gz`.
4. Follow `README-DEPLOYMENT.md` to configure `.env`, start the services and run `verify.sh`.

Production approval follows site acceptance of login, device collection, access isolation, backup/restore and capacity.
