---
title: IBM Cloud Performance Monitoring
source: https://xormon.com/IBM-Cloud-performance-monitoring.php
fetched: 2026-10-31
category: Cloud
---

# IBM Cloud Performance Monitoring

IBM Cloud Monitoring

|  |
| --- |
| [IBM Cloud monitoring schema](https://xormon.com/pics/IBM-Cloud-performance-monitoring/IBM-Cloud-monitoring.jpg) |

Data is obtained from:

- Configuration data: IBM Cloud API
- Perfomance data: OS agent

### Collected Metrics - OS agent

|  |  |
| --- | --- |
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

### Collected Metrics - IBM Cloud API

| Subsystem | Metric |
| --- | --- |
| **Workspace** | Region |
| Region Type |
| Workspace Status |
| Workspace Type |
| **Workspace IBM Power Systems** | Architecture |
| Container Format |
| Disk Format |
| Endianness |
| Hypervisor Type |
| Image Type |
| Operating System |
| Image State |
| **LPAR** | Status |
| Allocated Virtual Cores |
| Max Virtual Cores |
| Min Virtual Cores |
| Running Processors |
| Max Processors |
| Min Processors |
| Processor Type |
| Current Memory |
| Min Memory |
| Max Memory |
| Operating System |
| OS Type |
| Storage Pool |
| Storage Pool Affinity |
| Storage Type |
| System type |
| Disk Size |
| Migratable |
| Health Status |
| Network Name |
| External IP |
| IP Address |
| Mac Address |
| **VPC** | Bandwith |
| Confidential |
| Secure Boot |
| Lifecycle Reasons |
| Lifecycle Status |
| Memory |
| Profile Name |
| Startable |
| Status |
| Status Reason |
| Network Bandwith |
| Volume Bandwith |
| CPU Architecture |
| Virtual Cores |
| CPU Manufacturer |
| Minimum Provisioned Size |
| OS Name |
| OS Architecture |
| OS Display Name |
| OS Family |
| OS Vendor |
| OS Version |
| OS Status |
