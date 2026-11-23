# Deploy, upgrade and roll back OpenStorMon 2.4.30-osm.1

The candidate targets Linux amd64, Docker Compose, PostgreSQL 16 and TimescaleDB 2.29.2. Match the checkout to the Actions run and `release-metadata.json`. Keep the previous 2.3.21 artifacts. Store live data, backups and secrets inside the managed environment.

## Trial, approved media and later rebuilds

| Scenario | Media and procedure |
| --- | --- |
| Trial now | Download the `release-candidate` Actions artifact. The ZIP contains a deployment tarball, `SHA256SUMS` and an SBOM. The deployment tarball supplies Compose, templates, scripts and guides. Build or export the two images separately as shown below. |
| Production approval | Retain the commit or tag that passed site acceptance in the approved artifact store, together with the deployment tarball, offline archives for both images, checksums, image identities, `release-metadata.json`, SBOM and acceptance record. Candidate Actions artifacts are retained for 30 days. |
| Later fresh host | Retrieve and verify the same approved media, load both images and use First installation with a new host-specific `.env`. |
| Later rebuild of the original service | Retrieve the approved media and matching backup. Use Restore and rollback for a fresh directory and recover the original `.env` and `APP_SECRET` from that backup. Restore SSH keys, TLS and reverse-proxy configuration separately. |

If media is lost, rebuild from the recorded commit or tag and fixed image digests, then record the resulting hashes and revalidate. Use the retained image archives to redeploy the exact images that passed acceptance.

## Prepare installation media

1. On a networked Linux amd64 host check out the candidate commit and prepare Docker BuildKit, Compose v2, Python 3 and the pinned metadata parser.
2. Run `python3 -m pip install -r scripts/requirements-release.txt`, `bash scripts/build-image.sh` and `bash scripts/package-deployment.sh release`. Build access to npm and the pinned upstream registry image is required.
3. Fetch and export the pinned TimescaleDB and candidate app images:

```sh
   docker pull --platform linux/amd64 timescale/timescaledb@sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef
   docker tag timescale/timescaledb@sha256:343e54b05d0b039b5867cf054a6422d595f598af93b94507d61f9addd4815fef timescale/timescaledb:2.29.2-pg16
   bash scripts/export-offline-image.sh release/openstormon-2.4.30-osm.1-linux-amd64.tar.gz
   docker save timescale/timescaledb:2.29.2-pg16 | gzip -n > release/timescaledb-2.29.2-pg16-linux-amd64.tar.gz
   (cd release && sha256sum openstormon-deployment-2.4.30-osm.1.tar.gz openstormon-2.4.30-osm.1-linux-amd64.tar.gz timescaledb-2.29.2-pg16-linux-amd64.tar.gz > SHA256SUMS)
   ```

4. Run `sha256sum -c --strict SHA256SUMS` at the source and destination. Verify the candidate commit and image identities, use approved transfer and load both images with `docker load -i`.
5. Review third-party obligations before redistribution and assess remaining high-risk dependencies before production approval.

## First installation

Extract the bundle into a fresh local directory. Configure approved TLS. Copy `.env.example` to `.env` with mode 0600 and set distinct strong database and app secrets, bind address and UID/GID. Run `./install.sh` with the required directory permissions. Run `OPENSTORMON_VERIFY_URL=https://monitor.example.internal:8443/ ./verify.sh` with the trusted certificate. `OPENSTORMON_VERIFY_INSECURE=1` is for isolated tests using self-signed certificates.

Verify login, ACLs, a representative collection and existing Grafana checks. Configure OTLP/HTTP only with upstream entitlement and an approved collector. Check units, tags and cardinality in 2.4.30.

## Upgrade from 2.3.21

### Transfer existing settings

| 2.3.21 data or settings | Upgrade on the same host | Move to a replacement host |
| --- | --- | --- |
| `.env`, `APP_SECRET`, database configuration | Keep the original `.env` with mode `0600`. Preserve `APP_SECRET` and the original `DB_*` values for database access and existing encrypted credentials. | `restore.sh` restores `environment.env` as `.env`. Before the first start, change only host-specific settings such as `APP_BIND_IP`, ports or time zone as needed. Check custom UID/GID values and ownership. |
| Devices, collector settings, users, permissions, alerts and history | Keep the original database and `data/` mount. The new app runs migrations when it starts. | Restore the logical backup into an empty directory with the same PostgreSQL and TimescaleDB versions as the source. Verify it, then start the 2.4 app to migrate the restored database. |
| `files/` | Keep the original directory and mount. | `restore.sh` restores `openstormon-files.tar.gz` from the same backup. |
| `ssh-keys/`, custom mounts, TLS certificates, reverse proxy and firewall | Compare the old Compose with the new template and carry forward custom mounts and site settings. Verify external services and routing. | Transfer or reconfigure these separately. `backup.sh` contains only the database, `files/` and the environment file. |

Use `.env.example` for a fresh installation. For an existing service, use the original or restored `.env`. For a host move, follow Restore and rollback with the Compose and database versions matching the source. Validate the restore and start the 2.4 app using the same Compose project.

### Upgrade on the same host

1. Rehearse on a copy. Record the old image ID, DB major and extension, data paths, network, active service accounts and collection baseline. Prepare a separate restore location.
2. In the maintenance window stop the app and leave the database running. Use the candidate `backup.sh` in the old deployment directory or an equivalent corporate backup. Check DB, files and environment, protect and preserve external SSH keys and any Direct Hitachi tooling separately, and verify a second copy of the backup.
3. Preserve `.env`, the original `APP_SECRET` and the existing database versions. Update only the deployment files and app image. Confirm the original data paths and project. Start the app, let its migration run, then execute `verify.sh`.
4. Verify login, permissions, decryption of device credentials, historical data, alerts, Grafana and API, and watch for two collection cycles. Stop the upgrade on migration, data or access errors.
5. For a first Hitachi VSP integration that meets the Ops Center prerequisites, follow the deployment guide and validate Ops Center on one representative device. Confirm that fresh performance and configuration data continue to arrive.

On a replacement host, confirm Compose specifies `openstormon:2.4.30-osm.1`, both images are loaded and the logical restore has been verified. Start the app from the same directory and project:

```bash
docker compose -p openstormon-restore-change123 --env-file .env -f compose.yml up -d --no-build openstormon
```

## Restore and rollback

1. Stop the candidate and preserve the failing deployment. Put the verified Compose file and `restore.sh` in a fresh directory. Match the old deployment and app image and the database version from the backup.
2. On Linux with Docker, Python 3.12 or newer and ownership privileges, run `./restore.sh /secure/path/to/backup openstormon-restore-change123`. The script checks for a fresh location and project, starts the DB only, handles TimescaleDB pre/post restore, and restores the original app secret. Use matching DB and files backups.
3. Restore external SSH keys and applicable Hitachi Direct tools separately. Check mounts, version, permissions and port conflicts. Use the same explicit Compose project when starting the app. Verify login, credentials, samples and backfill before restoring traffic.
4. The rollback recovery point predates the upgrade. Decide how to export or recollect samples recorded afterwards. An older image alone cannot recover data after an incompatible migration.
