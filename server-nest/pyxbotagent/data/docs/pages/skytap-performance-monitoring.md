---
title: Skytap Performance Monitoring
source: https://xormon.com/Skytap-performance-monitoring.php
fetched: 2026-10-31
category: Cloud
---

# Skytap Performance Monitoring

KCU (Skytap) Monitoring

|  |
| --- |
| [Skytap monitoring example](https://xormon.com/pics/monitoring/Skytap-monitoring-example.jpg) |

Kyndryl Cloud Uplift (KCU) former Skytap monitoring.

Data is obtained from:

- Skytap API: configuration data
- Operating System agent: Perfomance data

|  |
| --- |
| [Skytap monitoring](https://xormon.com/pics/monitoring/Skytap-monitoring.jpg) |

### Collected Metrics - OS agent

|  |  |
| --- | --- |
| [CPU](https://xormon.com/IBM-Power-CPU-monitoring.php) | CPU phys, CPU usage |
| OS CPU | CPU sys, user, IO wait |
| CPU queue | Load avrg, Blocked processes |
| [JOB](https://xormon.com/job-top.php) | CPU, Memory |
| Memory utilization | Used, FS cache |
| LAN (ethernet adapters) | MB/sec, packet count |
| SAN (FC,vSCSI adapters) | MB/sec, packets/sec, Latency |
| Paging space utilization | Usage in % |
| Paging rate | MB/sec |
| [Filesystem usage](https://xormon.com/filesystem-monitoring.php) | Usage in %, GB |
| [Error log](https://xormon.com/error-log-monitoring.php) | errpt |
| [LVM](https://xormon.com/Logical-Volume-Manager.php) | filesystem, VG, LV, disk, storage, volume |
| [Disk multipath](https://xormon.com/multipath.php) | disk |

### Collected Metrics - Skytap API

| Subsystem | Metric |
| --- | --- |
| **LPAR** | Architecture |
| Guest OS |
| Guest OS Version |
| Run State |
| Rate Limited |
| Supports Multicore |
| CPUs per Socket |
| Policy CPUs Max |
| Policy CPUs Min |
| Policy Memory Max |
| Policy Memory Min |
| Policy Entitled Capacity Max |
| Policy Entitled Capacity Min |
| Current CPU Settings |
| Current Memory Settings |
| Max Memory Settings |
| Min Memory Settings |
| Current Entitled Capacity Settings |
| Max Entitled Capacity Settings |
| Min Entitled Capacity Settings |
| CPUs |
| Memory |
| Max Memory |
| Min Memory |
| Disk Information |
| Network Interfaces |
| **Environment** | Region |
| Region Backend |
| Run State |
| Rate Limited |
| Suspend on Idle |
| Suspend at Time |
| VM Count |
| SVMs |
| Licensed VM Count |
| Network Count |
| Shutdown on Idle |
| Shutdown at Time |
| Can Lock |
| Environment Lock |
