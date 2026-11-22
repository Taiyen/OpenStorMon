---
title: Backup Performance Monitoring
source: https://xormon.com/Backup-performance-monitoring.php
fetched: 2026-11-07
category: Backup / Tape
---

# Backup Performance Monitoring

Backup monitoring

XorMon, open source under GPL v3, monitors backup software: IBM Storage Protect (formerly IBM Spectrum Protect and Tivoli Storage Manager, TSM), Veeam Backup & Replication, Veritas NetBackup, Commvault, Rubrik and Cohesity. It graphs backup jobs, capacity and health status, and for TSM it reads the server database over ssh with a dedicated xormon user.

## How does XorMon monitor IBM Storage Protect (TSM)?

**XorMon reads the IBM Storage Protect (formerly IBM Spectrum Protect, Tivoli Storage Manager) database on the TSM server with a dedicated xormon user, and runs the TSM commands over ssh.**

The XorMon server reaches the TSM server on port 22 TCP, through a configured TSM client. The same collection gives XorMon the configuration, the activity log, the admin events and the health status of each TSM server.

Sources: [Backup installation](https://xormon.com/install-backup.php#IBMSpectrumProtect), updated 2026-07-26, and [collected metrics below](https://xormon.com/Backup-performance-monitoring.php#IBM-TSM), updated 2026-11-07.

## Which TSM metrics does XorMon collect?

**XorMon collects IBM Storage Protect metrics for the database, storage pools, volumes, nodes, activity and libraries, with total, used, free and utilized capacity per pool, volume and node.**

The database view adds cache and buffer hit, log and archive space, volumes in error, active and inactive backups, and tape counts with the scratch ratio. Per node, XorMon tracks the files count, backup and archived data, and missed and failed schedules, while activity shows files examined, affected and failed, capacity protected and written, and compression savings.

Sources: [collected metrics below](https://xormon.com/Backup-performance-monitoring.php#IBM-TSM), updated 2026-11-07, and [Feature matrix](https://xormon.com/feature-matrix.php), Backup tab.

## How do you monitor storage health and capacity for backups with XorMon?

**XorMon shows a health status and capacity metrics for the main supported backup products: repositories for Veeam Backup & Replication, pools, volumes and storage units for Veritas NetBackup, libraries and disk storage for Commvault, and pools, volumes and the database for IBM Storage Protect.**

Commvault disk storage reports capacity free, used and used in percent and deduplication savings, the figures needed for [capacity planning](https://xormon.com/glossary-Capacity-planning.php), and its jobs report [throughput](https://xormon.com/glossary.php#term-throughput), data volume and file rate. XorMon reads Commvault through the Core API on port 443, Veritas NetBackup through the REST API of the master server on port 1556, and Veeam through Veeam ONE on port 1239 or the Veeam B&R REST API on port 9419. Backup data is sampled and collected every 5 minutes, through CLI or REST API.

Sources: [product tabs below](https://xormon.com/Backup-performance-monitoring.php#Commvault), updated 2026-11-07, [Backup installation](https://xormon.com/install-backup.php), updated 2026-07-26, and [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04.

## Is XorMon free for backup monitoring?

**Yes. XorMon is open source and free to download, and its free edition monitors up to 2 backup devices, with no registration and no time limit.**

The Enterprise edition, which comes with a support contract, removes the device limits, and both editions ship from the same codebase. Every download also includes a 3 month unrestricted trial.

Sources: [Support and editions](https://xormon.com/support-ng.php) and [About Xorux](https://xormon.com/about-us.php).

## Key points

- Monitors IBM Storage Protect (TSM), Veeam Backup & Replication, Veritas NetBackup, Commvault, Rubrik and Cohesity.
- TSM: dedicated xormon user, TSM commands run over ssh on port 22.
- TSM metrics for the database, pools, volumes, nodes, activity and libraries, including utilized capacity.
- Health status and capacity for the main backup products, with data sampled and collected every 5 minutes.
- Free edition with up to 2 backup devices, free open source license (GPL v3).

## Backup products and collected metrics

Tabs on this page: Commvault, IBM Storage Protect, Rubrik, Veeam, Veritas NetBackup, Cohesity.

## Cohesity

Check [Cohesity Data Protect](https://xormon.com/storage/monitoring/Cohesity/Cohesity-monitoring.php) installation under storage section.

## Rubrik

Check [Rubrik CDM](https://xormon.com/storage/monitoring/Rubrik/Rubrik-monitoring.php) installation under storage section.

## Commvault

XorMon uses Commvault Core API to get data.

#### Examples

**Summary**

|  |
| --- |
| [Commvault monitoring](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-summary.jpg) |

**Job timeline**

|  |
| --- |
| [Commvault monitoring: job timeline](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-job-job-timeline.jpg) |

**Deduplication savings**

|  |
| --- |
| [Commvault monitoring: deduplication savings](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-deduplication-savings.jpg) |

**Disk capacity free**

|  |
| --- |
| [Commvault monitoring: disk capacity free](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-disk-capacity-free.jpg) |

**Library configuration**

|  |
| --- |
| [Commvault monitoring: library configuration](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-library-cfg.jpg) |

**Job throughput**

|  |
| --- |
| [Commvault monitoring: Job throughput](https://xormon.com/pics/backup/Commvault/Commvault-monitoring-job-throughput.jpg) |

#### Collected Metrics

| Subsystem | Metric | Commvault Backup & Replication |
| --- | --- | --- |
| **Job Timeline** |  | yes |
| **Media agent** | Configuration | yes |
| **Libraries** | Capacity | yes |
| Performance | yes |
| Media & Data | yes |
| Mount Paths | yes |
| Activity | yes |
| Hardware | yes |
| Health Status | yes |
| **Disk Storage** | Capacity Free | yes |
| Capacity Used | yes |
| Capacity Used in % | yes |
| Data on Disk (BET) | yes |
| Deduplication Savings | yes |
| Health Status | yes |
| **Jobs** | Job Activities | yes |
| Active Jobs | yes |
| Thrtoughput | yes |
| Data Volume | yes |
| Files Transfered | yes |
| File Rate | yes |

## Veeam

There are 2 ways how to monitor Veeam, both brings same data

- [Veeam One](https://xormon.com/install-backup.php#Veeam)
- [Veeam B&R REST API](https://xormon.com/install-backup.php#VeeamRESTAPI)

|  |
| --- |
| [Veeam Backup & Replication monitoring example 1](https://xormon.com/pics/backup/Veeam/Veeam-monitoring-example1.jpg) |

|  |
| --- |
| [Veeam Backup & Replication monitoring example 2](https://xormon.com/pics/backup/Veeam/Veeam-monitoring-example2.jpg) |

|  |
| --- |
| [Veeam Backup & Replication monitoring example 3](https://xormon.com/pics/backup/Veeam/Veeam-monitoring-example3.jpg) |

#### Collected Metrics

| Subsystem | Metric | Veeam Backup & Replication |
| --- | --- | --- |
| **Backup Repository** | Capacity | yes |
| **Tenant Repository** | Capacity | yes |
| **Jobs** (active, success, warning, failed, transfered data, avg duration, timeline) | VM Backup | yes |
| VM Replication | yes |
| File to Tape | yes |
| Sure Backup | yes |
| Agent Backup | yes |
| Application Backup | yes |
| Object Storage Backup | yes |
| Cloud Director Backup | yes |
| VM Copy | yes |
| VM Snapshot Only | yes |
| Backup to Tape | yes |
| Transaction Log Backup | yes |
| **Health Status** |  | yes |
| **[Alerting](https://xormon.com/alerting.php)** | Performance HW event | yes |

## IBM Storage Protect

Data is collected from the IBM Storage Protect (formerly IBM Spectrum Protect, Tivoli Storage Manager (TSM)) database on the TSM server via Operator role.
There must be enabled ssh access somewhere where is running the TSM server/client to execute TSM commands.

|  |
| --- |
| [IBM Storage Protect TSM monitoring schema](https://xormon.com/pics/backup/IBM-Storage-Protect-TSM-monitoring-schema.jpg) |

#### Collected Metrics

| Subsystem | Metric |
| --- | --- |
| **Configuration** | Total |
| Volume Path |
| Node |
| Database |
| Admin events |
| Activity log |
| **Status** | Health Status |
| **Database** | Capacity Used / Free |
| Cache Hit |
| Buffer Hit |
| Log Total / Used / Free |
| Active Total / Used / Free |
| Failover Total / Used / Free |
| Mirror Total / Used / Free |
| Archive Total / Used / Free |
| Volumes Count |
| Volumes in error |
| R/W Volumes Count |
| Non-accesible Volumes Count |
| Active Backups |
| Inactive Backups |
| Nodes Count |
| Locked Nodes Count |
| Libraries Count |
| Scratched Tapes Count |
| Total Tapes Count |
| Private Tapes Count |
| Scratch Ratio |
| **Pool** | Total / Used / Free |
| Max Scratch |
| Scratch Used |
| Utilized |
| **Volume** | Total / Used / Free |
| Utilized |
| **Node** | Total / Used / Free |
| Utilized |
| Files Count |
| Backup |
| Archived |
| Missed Schedule |
| Failed Schedules |
| **Activity** | Capacity Used |
| Files Failed |
| Files Examined |
| Files Affected |
| Capacity Protected |
| Capacity Written |
| Compress savings |
| **Library** | Private Count |
| Scratch Count |
| Scratch Ratio |

## Veritas NetBackup

XorMon uses Veritas NetBackup REST API inteface provided by the Veritas NetBackup Master server to get all necessary data.
Supported Veritas NetBackup versions: 8.2+, 9.0+ and 10.+

#### Collected Metrics

| Subsystem | Metric |
| --- | --- |
| **POOL** | Capacity |
| Data |
| Activity |
| **Volume** | Capacity |
| Data |
| Activity |
| **Host** | Data |
| Activity |
| **STU** | Data |
| Capacity |
| Activity |
| **Policy** | Data |
| Activity |
| **Node** | Data |
| **Job** | Activity |
| **Mapping** | Host2Volume |
| STU2DiskPools |
| STU2MediaServers |
| **Health Status** |  |
| **[Alerting](https://xormon.com/alerting.php)** | Performance HW event |
