---
title: Google Cloud Performance Monitoring
source: https://xormon.com/GoogleCloud-performance-monitoring.php
fetched: 2026-11-11
category: Cloud
---

# Google Cloud Performance Monitoring

Google Cloud Monitoring

Google Cloud performance monitoring in XorMon collects data via the Google Cloud Monitoring API. XorMon graphs CPU %, data, IOPS and network for Compute Engine, plus memory and processes with the Cloud Monitoring Agent, and CPU %, IOPS, network, memory, storage and connections for Google SQL databases running MySQL or PostgreSQL.

## Which Google Cloud services and metrics does XorMon monitor?

**XorMon monitors two Google Cloud services: Compute Engine and Google SQL, with MySQL and PostgreSQL.**

For Google SQL with MySQL, XorMon collects CPU %, IOPS, Net, memory, storage, connections, queries, questions, InnoDB pages, InnoDB buffer, InnoDB data fsync and InnoDB log fsync. For Google SQL with PostgreSQL, it collects CPU %, IOPS, Net, memory, storage, connections and transactions.

Sources: [Google Cloud monitoring](https://xormon.com/GoogleCloud-performance-monitoring.php), updated 2026-11-11, and [Feature matrix](https://xormon.com/feature-matrix.php).

## How does XorMon monitor Google Compute Engine?

**For Compute Engine, XorMon collects CPU %, data, IOPS and Net, plus memory and processes with the Cloud Monitoring Agent.**

The data frequency table lists Google Cloud with a sample rate of 1 minute and data collection every 20 minutes. The Change Tracker records the disk size and instance size of Google Cloud compute instances.

Sources: [Google Cloud monitoring](https://xormon.com/GoogleCloud-performance-monitoring.php), updated 2026-11-11, [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04, and [Change Tracker](https://xormon.com/CFG-Tracker.php), updated 2026-10-19.

## Does XorMon use the Google Cloud Monitoring API or the Cloud Monitoring Agent?

**XorMon collects Google Cloud data via the Google Cloud Monitoring API; only Compute Engine memory and processes require the Cloud Monitoring Agent.**

The XorMon deployment page lists the Google Cloud Monitoring API as the data source for Google Cloud.

Sources: [Google Cloud monitoring](https://xormon.com/GoogleCloud-performance-monitoring.php), updated 2026-11-11 and [XorMon deployment](https://xormon.com/install-ng.php).

## Key points

- Collects Google Cloud data via the Google Cloud Monitoring API, sampled every minute and collected every 20 minutes.
- Covers two services: Compute Engine and Google SQL, with MySQL and PostgreSQL.
- Compute Engine: CPU %, data, IOPS and Net; memory and processes with the Cloud Monitoring Agent.
- Change Tracker records the disk size and instance size of Google Cloud compute instances.

## Google Cloud supported services and collected metrics

|  |
| --- |
| [Google Cloud monitoring schema](https://xormon.com/pics/GoogleCloud-performance-monitoring/GoogleCloud-performance-monitoring.jpg) |

Data is collected via Google Cloud Monitoring API

### Supported services

- Compute Engine
- Google SQL

### Collected Metrics

- #### Compute Engine

  - CPU %
  - Data
  - IOPS
  - Net
  - Memory\*
  - Processes\*
- #### Google SQL

  - MySQL
    - CPU %
    - IOPS
    - Net
    - Memory
    - Storage
    - Connections
    - Queries
    - Questions
    - InnoDB Pages
    - InnoDB Buffer
    - InnoDB data fsync
    - InnoDB log fsync
  - Postgres
    - CPU %
    - IOPS
    - Net
    - Memory
    - Storage
    - Connections
    - Transactions

\* with [Cloud Monitoring Agent](https://cloud.google.com/monitoring/agent)
