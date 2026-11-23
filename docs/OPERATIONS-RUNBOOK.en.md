# OpenStorMon operations runbook

The commands and image baseline below describe `2.3.21-osm.1`. For the 2.4 candidate, use the [upgrade and rollback guide](upgrade/2.4/UPGRADE-ROLLBACK.en.md).

## 1. Baseline

Run Compose from `/opt/openstormon`. The app image is `openstormon:2.3.21-osm.1`, the DB image is `timescale/timescaledb:2.29.2-pg16`, and PostgreSQL is 16. HTTPS uses TCP 8443 or `APP_PORT` in `.env`. Agent traffic uses TCP 8162. Keep database TCP 5432 inside Compose. Persistent data is in `data/`, `files/` and `ssh-keys/`; copy staged `backups/` to company backup storage.

## 2. Health and routine checks

```bash
docker compose --env-file .env -f compose.yml ps
docker compose --env-file .env -f compose.yml logs --since 24h openstormon
docker compose --env-file .env -f compose.yml logs --since 24h timescaledb
df -h /opt/openstormon
```

Check both containers, HTTPS, restart frequency, capacity limits and the newest device sample. Run `sudo ./verify.sh` after changes and in regular checks. It verifies Compose, the app selector, PostgreSQL version, TimescaleDB version and feature set, and HTTPS.

## 3. Start and stop

Restart just the app, stop the stack, or start the installed images using these commands as appropriate:

```bash
docker compose --env-file .env -f compose.yml restart openstormon

docker compose --env-file .env -f compose.yml stop

docker compose --env-file .env -f compose.yml up -d --no-build
```

Protect the bind-mounted `data/` and `files/` directories. Take and verify backups before any approved cleanup.

## 4. Backup

Use `sudo ./backup.sh` with the version-specific procedure. Each timestamped backup contains `openstormon-db.dump` (custom format), `openstormon-files.tar.gz`, confidential `environment.env` and `SHA256SUMS`. Encrypt the backup, restrict access, and apply the company's retention, off-site and RPO/RTO policies. GitHub Release is for installation media.

## 5. Restore rehearsal

Use an isolated environment first. Confirm backup timestamp, change approval, preservation of current data and the recovery point. For the older 2.3 restore process, verify the checksums, stop the app, preserve and restore `files/` with UID/GID 1001, restore the matching DB, and start and verify the stack. The exact legacy SQL and file commands are in the [Traditional Chinese runbook](OPERATIONS-RUNBOOK.md). For a 2.4 upgrade rollback, use the fresh-directory procedure in the [upgrade guide](upgrade/2.4/UPGRADE-ROLLBACK.en.md). Sample login, ACL, current equipment data, alerts and reports, and record elapsed time and results.

## 6. Upgrade

Use pinned images and Compose. Review new release notes, SBOM, known issues and migrations. Verify a backup, keep the old image, deployment and `.env`, and verify new artifacts at both transfer points. Load the approved image with Docker. Keep PostgreSQL major and the TimescaleDB extension fixed during the app upgrade. Validate Compose, replace the app in the maintenance window, run `verify.sh` and check migration, login, device data, ACL/API, alerts and reports. Keep the old image through the observation window.

## 7. Rollback

The old image can be used directly only when the resulting data remains compatible. After an incompatible migration, restore the database and `files/` from the same pre-upgrade backup. Record old/new versions, event and migration times, logs, gaps, recovery point and verification evidence.

## 8. Troubleshooting

- **App unavailable**. Inspect Compose status, application logs and HTTPS. Check the DB, port conflicts, TLS/proxy and host resources. Use diagnostic TLS exceptions only in controlled local testing.
- **Database unhealthy**. Check TimescaleDB logs, `pg_isready`, disk, ownership, OOM and prior shutdown before repairs. Preserve the DB and backups.
- **Device stopped collecting**. Identify device, collector or system scope. Check network, DNS, time, credential expiry and lockouts. Compare logs with the last successful sample. Resolve the exact access problem and verify gap, alert recovery and fresh dashboards.
- **Hitachi Ops Center on 2.4**. Check Common Services authentication, Analyzer sample freshness, Configuration Manager device ID and permissions. Keep the previous device configuration and compare old/new samples after switching. [Hitachi collection guide](../deployment/HITACHI-VSP.md)
- **Hitachi Direct**. Verify model, microcode and compatible Java/Export Tool versions. Check bind mounts, `java -version`, `java_path_export_tool`, tool home, permissions and fresh performance samples. Retain old tool versions and mount settings for recovery. Back up external `hitachi/` directories separately. [Direct deployment](../deployment/README-DEPLOYMENT.en.md)

## 9. Monitoring and records

Monitor containers, HTTPS, DB health, CPU, RAM, disk, growth, backup results and sample freshness. Track changes, restores, failed upgrades, access changes and incidents in the corporate ITSM/audit process. Protect environment files, passwords, private keys and API keys in logs and tickets.
