---
title: Data Migration
source: https://xormon.com/data-migration.php
fetched: 2026-11-09
category: Features
---

# Data Migration

Migration

### Migration from LPAR2RRD / STOR2RRD

If you already using our 1st generation tools [XorMon Original](https://original.xormon.com), [LPAR2RRD](https://www.lpar2rrd.com) and [STOR2RRD](https://www.stor2rrd.com) you might want to migrate data from them to XorMon.

#### Performance data

No, this is not supported.

#### Device definition

You can export LPAR2RRD and STOR2RRD devices definitions (include name, IP, user access) and import them into XorMon for fast start up.
Follow [this procedure](https://xormon.com/devices_export.php).

In general, you can run XorMon and our legacy tools (LPAR2RRD, STOR2RRD, and XorMon Original) simultaneously for monitoring the same devices.
Then, you can collect new data in XorMon and start using it as the primary platform as soon as you have enough collected data history.

#### License migration

If you are already our customer and using enterprise edition of our 1st gen tools (LPAR2RRD, STOR2RRD, XorMon Original) then XorMon license is covered by your existing service support contract for the same environment size, no extra fee.
There 3 months trial period after initial XorMon installation. No any restrictions, it is switched to the free edition after expiration.
Let us know before the trial expiration for the license, we will provide it to you.

#### LPAR2RRD, STOR2RRD deactivation

You can deactivate the legacy tools and keep them running for historical data purposes only without getting new data.
Just comment out all load\*sh scripts in the crontab. Historical data will stay available there.

### XorMon migration

[Follow this docu](https://xormon.com/xormon-migration.php) to migrate XorMon instance to a new server.

### Migrating XorMon Running in a Container

Back up the XorMon files and database on the source virtual machine, and restore them on the new virtual machine.

Follow the "Backup" and "Restore" instructions in the corresponding section:

- [Docker Compose](https://xormon.com/install-docker.php#compose)
- [Docker run](https://xormon.com/install-docker.php#docker-run)
- [Podman](https://xormon.com/install-docker.php#podman)

### PostgreSQL filesystem migration

[Follow this docu](https://xormon.com/database-FS-migration.php) in case you want to migrate the database of the running XorMon to a different directory.
