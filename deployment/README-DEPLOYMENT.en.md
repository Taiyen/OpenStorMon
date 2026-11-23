# OpenStorMon 2.4.30-osm.1 deployment

This candidate targets Linux amd64 and Docker Compose. Rehearse in an isolated environment and use the [upgrade, restore and rollback guide](../docs/upgrade/2.4/UPGRADE-ROLLBACK.en.md) for transfer and verification.

## Versions and host

OpenStorMon `2.4.30-osm.1` supplies Web, API and collection. The XorMon-derived source is GPL-3.0-or-later. The separate `timescale/timescaledb:2.29.2-pg16` image provides PostgreSQL 16 with the community feature set and retains its licenses. Pin the verified PG16 image and keep database changes separate from application upgrades.

Start test sizing at 4 vCPU, 16 GiB RAM and 100 GiB free space. Measure production needs using collection, retention and report load. Under `/opt/openstormon` keep `compose.yml`, `.env`, PostgreSQL `data/`, persistent `files/`, optional `ssh-keys/` and logical `backups/`. Publish TCP 8443 for HTTPS and TCP 8162 for agents as needed. Keep database TCP 5432 internal to Compose.

The database name `xormon`, default UID/GID `1001:1001` and `/home/xormon/.ssh` retain compatibility. The entrypoint starts the process manager with this identity, `install.sh` prepares file ownership, and `verify.sh` checks the actual process identity. Test custom IDs with equivalent mounts.

## Offline images and installation

For trial media, production retention and later host rebuilds, see the [deployment lifecycle guide](../docs/upgrade/2.4/UPGRADE-ROLLBACK.en.md#trial-approved-media-and-later-rebuilds).

The candidate CI provides deployment files, metadata, SHA256SUMS and an image SBOM. The guide above explains how to build and export the two images. The older installer archives are available in the `v2.3.21-osm.1` prerelease.

```bash
sha256sum -c --strict SHA256SUMS
docker load -i openstormon-2.4.30-osm.1-linux-amd64.tar.gz
docker load -i timescaledb-2.29.2-pg16-linux-amd64.tar.gz
```

```bash
sudo mkdir -p /opt/openstormon
sudo tar -xzf openstormon-deployment-2.4.30-osm.1.tar.gz \
  -C /opt/openstormon --strip-components=1
cd /opt/openstormon
sudo cp .env.example .env
sudo chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
```

Use two distinct random values for `DB_PASSWORD` and `APP_SECRET`. Keep `DB_DATABASE=xormon` and `OPENSTORMON_DISTRIBUTION=independent`.

```bash
sudo chmod +x install.sh verify.sh backup.sh
sudo ./install.sh
sudo OPENSTORMON_VERIFY_URL=https://monitor.example.internal:8443/ ./verify.sh
```

Open `https://<host>:8443/` or the approved DNS name. Change the initial password after first login.

## Hitachi VSP

[Choose Ops Center or Direct](HITACHI-VSP.md). Ops Center uses REST APIs for performance and configuration. Any device configured for Ops Center requires no Java, Export Tool or CCI in the OpenStorMon container.

### Direct mounts

Direct performance collection uses Export Tool or Export Tool 2 and a compatible Java runtime. Check model, microcode, required JRE, licensing, device permissions and network with the vendor. Some tools need Java 8, others Java 11. Keep complete Linux amd64 runtime directories under `hitachi/java/` and matching versioned vendor tools under `hitachi/export-tools/`. Record source, versions, licenses and checksums. Keep these artifacts in approved media storage.

Append the applicable mounts to the existing service in the deployment copy. The example retains the original files and SSH mounts.

```yaml
services:
  openstormon:
    volumes:
      - ./files:/app/server-nest/files
      - ./ssh-keys:/home/xormon/.ssh
      - ./hitachi/java/jre8:/opt/hitachi/java/jre8:ro
      - ./hitachi/export-tools:/opt/hds
```

Mount Java read-only. Give Export Tool only the write access it actually needs. Verify host paths exist and that UID/GID `1001:1001` can access them. `install.sh` and `verify.sh` explicitly use `-f compose.yml`; provide any added mounts there for these workflows.

```bash
docker compose --env-file .env -f compose.yml config --quiet
docker compose --env-file .env -f compose.yml up -d --no-build --force-recreate openstormon
docker compose --env-file .env -f compose.yml exec -T openstormon /opt/hitachi/java/jre8/bin/java -version
docker compose --env-file .env -f compose.yml exec -T openstormon test -r /opt/hds/83-01-28/runUnix.sh
```

Substitute actual Java and microcode values. Check permissions, runtime completeness, ABI, native libraries and symbolic links if Java fails. Configure the device-specific `java_path_export_tool` under **Settings → Device → Storage → Advanced**, and confirm **Export Tool home**, for example `/opt/hds/83-01-28`. Run the device test and watch for fresh samples. Protect equipment credentials in logs and tickets. [Direct troubleshooting](../docs/OPERATIONS-RUNBOOK.en.md)

## Acceptance

Verify product identity and version, edition notice, PostgreSQL 16, TimescaleDB 2.29.2 and `timescale` GUC. Test login, device collection, alerts, reports, topology, export and required APIs. Missing, invalid and expired keys should yield HTTP 401. Verify ACL denial and investigate unexpected HTTP 402 or invalid-license logs. Production acceptance requires the intended equipment and access scenarios.

## Routine work

```bash
docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs -f openstormon
docker compose --env-file .env -f compose.yml stop openstormon
./backup.sh
docker compose --env-file .env -f compose.yml start openstormon
```

Backups include a PostgreSQL custom-format dump, persistent files archive, environment and checksums. Use corporate backup storage and practise restores. Restore into a new directory and Compose project using an aligned DB, files and environment.

Keep the verified TimescaleDB version while upstream supports PostgreSQL 16. If a compatibility, security or functional requirement justifies a database change, test it separately. Roll back irreversible migrations using matching pre-upgrade DB and files.
