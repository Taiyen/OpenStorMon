---
title: Linux ZFS Monitoring
source: https://xormon.com/Linux-ZFS-monitoring.php
fetched: 2026-10-31
category: Servers / Virtualization
---

# Linux ZFS Monitoring

OpenZFS monitoring

The [OS agent](https://xormon.com/server/monitoring/Linux/Linux-agent.php) collects Linux OpenZFS configuration and performance data which are presented in XorMon.

#### Monitored scope

- Pool
  - IOPS
  - Data throughput in MB/sec
  - Memory size
  - Memory allocated
  - Memory free
  - Capacity used in %
  - Fragmentation in %
- Cache %
  - Hit
  - Ioh
  - Miss
  - L2 Hit
  - L2 Miss
  - L2 Miss Prefetch
- VDEV
  - IOPS
  - Data throughput in MB/sec
  - Memory allocated
  - Memory free
- Disk
  - IOPS
  - Data throughput in MB/sec
- Configuration

#### Examples

**Configuration**

|  |
| --- |
| [Linux ZFS monitoring cfg](https://xormon.com/pics/Linux/monitoring/Linux-ZFS-monitoring-configuration.jpg) |

**Pool IOPS**

|  |
| --- |
| [Linux ZFS monitoring pool](https://xormon.com/pics/Linux/monitoring/Linux-ZFS-monitoring-pool-IOPS.jpg) |

**Cache**

|  |
| --- |
| [Linux ZFS monitoring cache](https://xormon.com/pics/Linux/monitoring/Linux-ZFS-monitoring-cache.jpg) |
