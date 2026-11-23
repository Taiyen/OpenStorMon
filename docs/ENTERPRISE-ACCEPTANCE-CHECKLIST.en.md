# OpenStorMon enterprise acceptance checklist

Record the owner, date, result and evidence location for each item. The original checklist uses the private `v2.3.21-osm.1` prerelease.

## 1. Release and install media

- [ ] Use assets from the same release. Verify `sha256sum -c SHA256SUMS` before and after approved transfer.
- [ ] Save release URL, download date, handler and malware scan result.
- [ ] Review both image SBOMs, provenance and third-party notices.

## 2. Host and network

- [ ] Docker Engine and Compose meet corporate support criteria.
- [ ] Monitor CPU, RAM, disk, inodes and backup capacity.
- [ ] Allow only required ports such as TCP 8443 and 8162. Keep database TCP 5432 inside Compose.
- [ ] Verify DNS, NTP, time zone and management routes. Approve production TLS and any reverse proxy or load balancer. Apply least-privilege firewall rules.

## 3. Installation and health

- [ ] Set distinct strong `DB_PASSWORD` and `APP_SECRET` values. Set `.env` permissions to 0600.
- [ ] Check the independent selector, PostgreSQL 16 and TimescaleDB 2.29.2.
- [ ] Run Compose config validation, `install.sh` and `verify.sh`.
- [ ] Verify the OpenStorMon version in About/License and check recovery and persistent data after a container restart.

## 4. Accounts, access and API

- [ ] Change the initial password and document the custodian and emergency access.
- [ ] Create minimum required roles and test device, group, dashboard, report and settings ACLs. Confirm denied users cannot read or modify unauthorized data.
- [ ] Record API key owners, purpose, expiry and revocation. Confirm invalid or missing credentials return 401. Test account departure, role change and emergency revocation.

## 5. Devices and collection

- [ ] Test a representative model per device class and use a dedicated minimum-privilege collector account.
- [ ] Verify device identity, time zone, historical and current performance, capacity and health.
- [ ] Test pause, invalid credentials, network outage and recovery. Observe collection across the agreed schedule window.
- [ ] On 2.4 with Hitachi VSP, record the access method. Validate fresh performance and configuration for the selected route using the [Hitachi guide](../deployment/HITACHI-VSP.md).

## 6. Features

- [ ] Verify actual Storage/SAN/Server views, dashboards, groups, aliases, tags and required Topology/CMDB relationships.
- [ ] Verify alert trigger, delivery and clear, plus report and exporter ranges, content and role masking.
- [ ] Check Change Tracker, Logs and Self Monitoring. Disable or restrict unused features.

## 7. Backup, restore and rollback

- [ ] Verify `backup.sh` outputs DB, files, environment and hashes. Encrypt backups and restrict access to `environment.env`.
- [ ] Perform a full isolated restore, run `verify.sh` and sample functions.
- [ ] Record RPO, RTO, retention, ownership and rehearsal frequency. Verify image rollback with matching data and files after irreversible migrations.

## 8. Capacity, monitoring and operations

- [ ] Measure compute, disk and database growth with expected device counts, frequency, retention and reports.
- [ ] Monitor containers, HTTPS, DB, disk and backup results. Retain logs safely and exclude credentials.
- [ ] Practise startup, shutdown, diagnosis, backup and rollback using the [operations runbook](OPERATIONS-RUNBOOK.en.md).
- [ ] Assign incident escalation, change windows, upgrade ownership and vulnerability response.

## 9. Sign-off

| Role | Name | Result | Date | Evidence/change reference |
| --- | --- | --- | --- | --- |
| System operations | | | | |
| Network/security | | | | |
| Backup/DR | | | | |
| Application team | | | | |
| Service owner | | | | |

Record approval, conditional approval with exceptions and owners, or rejection with corrective actions. Internal approval is an organizational governance decision. Review licenses, trademarks, components and source delivery before external distribution.
