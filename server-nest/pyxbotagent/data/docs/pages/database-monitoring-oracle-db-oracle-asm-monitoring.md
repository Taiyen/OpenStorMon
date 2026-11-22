---
title: Oracle ASM Monitoring
source: https://xormon.com/database/monitoring/Oracle-DB/Oracle-ASM-monitoring.php
fetched: 2026-09-04
category: Databases
---

# Oracle ASM Monitoring

Oracle DB ASM monitoring

XorMon is monitoring Oracle ASM. Capacity, Performance and Topology.
To get in place, you need to enhance user rights as per [installation docu](https://xormon.com/install-database.php#OracleDB), search a note "2.4.0".

|  |
| --- |
| [Oracle DB monitoring: ASM diskgroup](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-ASM-monitoring-diskgroup1.jpg) |

#### Metrics

**ASM diskgroup**:

- Configuration
- Used in %
- Used in GiB
- Free in GiB
- Usable after a disk failure
- Offline disks

**ASM disk**:

- Configuration
- Used in %
- Used in GiB
- Free in GiB
- Total IOPS
- Read IOPS
- Write IOPS
- Data in MB/sec
- Latency in mili sec
- Hot/Cold IOPS
- Hot/Cold MB/sec
- IO Errors

#### Topology

When you have connected a storage to XorMon where ASM disks reside, then you get full topology path for each ASM disk to its back-end storage volume.
There are 2 topology views:

- DB instance - ASM disk group - Storage volume
- ASM disk group - Storage volume

|  |
| --- |
| [Oracle DB monitoring : ASM Topology 1](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-ASM-monitoring-Topology.jpg) |

|  |
| --- |
| [Oracle DB monitoring : ASM Topology 2](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-ASM-monitoring-Topology-1.jpg) |

#### Examples

**Oracle ASM disk: read IOPS**:

|  |
| --- |
| [Oracle DB monitoring: ASM disk read IOPS](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-ASM-monitoring-disk-read-IOPSy.jpg) |

**Oracle ASM disk: latency**:

|  |
| --- |
| [Oracle DB monitoring: ASM disk latency](https://xormon.com/pics/Oracle-DB-monitoring/Oracle-DB-ASM-monitoring-disk-latency.jpg) |
