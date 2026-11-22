---
title: IBM Power System AIX Performance Monitoring
source: https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-System-AIX-performance-monitoring.php
fetched: 2024-11-24
category: Servers / Virtualization
---

# IBM Power System AIX Performance Monitoring

Monitoring: AIX, IBM i, VIOS, Linux on Power

IBM Power performance monitoring tracks CPU, shared processor pools, memory and adapter traffic on IBM Power servers and their LPARs. XorMon, open source under GPL v3, collects this data through the HMC REST API for AIX, IBM i, VIOS and Linux on Power LPARs, and adds OS metrics from agents in AIX, VIOS and Linux on Power LPARs.

## Which IBM Power monitoring tool covers servers, CPU pools and LPARs?

**XorMon monitors IBM Power servers, CPU pools, shared processor pools and LPARs running AIX, VIOS, IBM i and Linux on Power, and graphs CPU at LPAR, server and shared CPU pool level.**

CPU graphs show CPU Phys, CPU Usage, CPU Virtual and CPU Entitled. Adapter graphs cover FC, Ethernet, SEA, vSCSI, SAS and SR-IOV adapters, per server and in total. Memory allocation, Shared Storage Pools, Power Enterprise Pools 2.0 and power consumption are also monitored. LPAR2RRD and STOR2RRD are legacy tools. XorMon is their full-stack successor, and all new development goes into XorMon. Per the [Migration](https://xormon.com/data-migration.php) page, LPAR2RRD and STOR2RRD can run alongside XorMon on the same devices during the move, device definitions can be imported, and the XorMon license is covered, at no extra fee, by the existing support contract of enterprise edition customers of those tools for the same environment size. Performance history is not migrated.

Sources: [IBM Power CPU monitoring](https://xormon.com/IBM-Power-CPU-monitoring.php) and [Adapter monitoring](https://xormon.com/IBM-Power-adapters-monitoring.php), both updated 2026-05-04, [About Xorux](https://xormon.com/about-us.php), and [Migration](https://xormon.com/data-migration.php), updated 2026-07-26.

## How does XorMon collect IBM Power data from the HMC?

**XorMon reads IBM Power performance data from the HMC REST API with a read-only user; the data is sampled every minute and collected every 20 minutes.**

The REST API is supported on HMC v8 and later over TCP port 443 (older HMCs might require port 12443), and HMC performance data collection (LongTermMonitor) must be turned on. Power Enterprise Pools 2.0 data comes from the read-only CMC REST API. Server data is kept as 1 minute averages for 1 month, 5 minute averages for 3 months, 1 hour averages for 6 months, 6 hour averages for 1 year and daily averages for 3 years, and retentions can be adjusted without data loss.

Sources: [IBM Power monitoring setup](https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-monitoring-installation.php), updated 2026-05-12, [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04, and [Data retention](https://xormon.com/data_retention.php), updated 2026-05-04.

## How are AIX and VIOS monitored inside the LPAR?

**An OS agent in each AIX or VIOS LPAR adds metrics that are available only from the operating system; the HMC provides basic CPU usage and memory allocation.**

Two agents are available for AIX and VIO servers: the XorMon agent written in Go, which is preferred, and the older Perl agent, which supports AIX 5.3 and later. The agent collects performance, configuration and log data every minute and sends the data to the XorMon server over TCP port 8162, on connections opened by the monitored host only. It adds CPU sys, user and IO wait, memory, paging, FC and vSCSI adapter latency, filesystem usage, the errpt error log, LVM and disk multipath. When the HMC is also monitored, agent data is mapped under its LPAR.

Sources: [AIX monitoring](https://xormon.com/server/monitoring/AIX/AIX-monitoring-agent.php), updated 2026-11-02, and [AIX agent installation](https://xormon.com/install-agent-AIX.php), updated 2026-10-27.

## How does XorMon help size LPARs and alert on problems?

**The Resource Configuration Advisor checks the CPU, memory and IO setup of all LPARs and CPU pools against their utilization history, and alerts can be set on any metric XorMon collects.**

The Advisor runs once a day after midnight, collects average and peak CPU, memory and IO utilization for the last day, week and month, and suggests resource changes; the administrator decides what to apply. Event alerts are sent when a device turns red in the health status dashboard, followed by a clear alert when it returns to green. Alerts go out by email, SNMP trap, ServiceNow, Zabbix, Discord or Telegram.

Sources: [Resource Configuration Advisor](https://xormon.com/Resource-Configuration-Advisor.php), updated 2026-10-28, [Alerting](https://xormon.com/alerting.php), updated 2026-10-13, and [Alerting integrations](https://xormon.com/alerting-integrations.php), updated 2026-10-22.

## Key points

- Monitors IBM Power servers, CPU and shared processor pools, and AIX, VIOS, IBM i and Linux on Power LPARs.
- Reads the HMC REST API with a read-only user, and the CMC for Enterprise Pools 2.0.
- HMC data is sampled every minute and collected every 20 minutes.
- OS agents in AIX and VIOS add CPU, memory, paging, adapter, filesystem, error log, LVM and multipath metrics.
- Resource Configuration Advisor, alerts, SAN and LAN topology, free open source license (GPL v3).

To compare XorMon with SolarWinds or ManageEngine OpManager for IBM Power monitoring, read the [SolarWinds comparison](https://xormon.com/SolarWinds-alternatives.php) and the [ManageEngine OpManager comparison](https://xormon.com/ManageEngine-OpManager-alternatives.php).

## Monitored resources, metrics and OS agent data

[![AIX monitoring example](https://xormon.com/pics/IBM-Power-Systems-monitoring/AIX-IBM-performance-monitoring.jpg)](https://xormon.com/pics/IBM-Power-Systems-monitoring/AIX-IBM-performance-monitoring.jpg)

Tool gets data via HMC REST API.

### Monitoring Resources

- [CPU total](https://xormon.com/IBM-Power-CPU-monitoring.php)
- CPU pool
- Shared Processor Pools
- LPAR (AIX, VIO, IBMi, Linux on Power)
- [Physical and Logical interfaces](https://xormon.com/IBM-Power-adapters-monitoring.php)
- [Shared Storage Pools](https://xormon.com/IBM-Power-Shared-Storage-Pools.php)
- [Enterprise Pools 2.0 (PEP2.0)](https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-monitoring-installation.php#CMC)
- [Topology](https://xormon.com/IBM-Power-SAN-Topology.php)
- Power consumption

### Monitoring Metrics

- [CPU usage](https://xormon.com/IBM-Power-CPU-monitoring.php) in
  - Core
  - Physical Core
  - %
- Memory allocation
- Eth/FCS/SR-IOV/SAS/IVE adapter performance (MB/sec, IO per sec, Latency)

### Other Monitoring Features

- [CPU Workload Estimator](https://xormon.com/IBM-Power-CPU-Workload-Estimator.php)
- [Resource Configuration Advisor](https://xormon.com/Resource-Configuration-Advisor.php)
- [Historical Reporting](https://xormon.com/reporter.php)
- [Custom Groups](https://xormon.com/custom_groups.php)
- [Heatmap](https://xormon.com/heatmap.php)
- [Trends](https://xormon.com/Enhanced-Predictions.php)
- [WLM](https://xormon.com/AIX-WLM-monitoring.php)
- [SFP Power](https://xormon.com/IBM-Power-Systems-SFP-Power-monitoring.php)
- Configuration

Additional detailed OS data can be obtained from [AIX / VIO / Linux on Power](https://xormon.com/server/monitoring/AIX/AIX-monitoring-agent.php) OS agents running in LPARs.

|  |  |
| --- | --- |
| OS CPU | CPU sys, user, IO wait |
| CPU queue | Load avrg, Blocked processes |
| [JOB](https://xormon.com/job-top.php) | CPU, Memory |
| Memory utilization | Used, FS cache, Pinned |
| LAN (ethernet adapters) | MB/sec, packet count, errors |
| SAN (FC,vSCSI adapters) | MB/sec, IO/sec, Latency, errors |
| Paging space utilization | Usage in % |
| Paging rate | MB/sec |
| [Filesystem usage](https://xormon.com/filesystem-monitoring.php) | Usage in %, GB |
| [Error log](https://xormon.com/error-log-monitoring.php) | errpt |
| [LVM](https://xormon.com/Logical-Volume-Manager.php) | filesystem, VG, LV, disk, storage, volume |
| [Disk multipath](https://xormon.com/multipath.php) | disk |
| Shared Ethernet Adapted (SEA) | MB/sec, packet count |
| [WLM](https://xormon.com/AIX-WLM-monitoring.php) | CPU, Memory, DKIO |
| [SFP monitoring](https://xormon.com/IBM-Power-Systems-SFP-Power-monitoring.php) | Power [dBm] |

New to the terms used on this page? See the glossary entries for [HMC](https://xormon.com/glossary-HMC.php), [VIOS](https://xormon.com/glossary-VIOS.php) and [LPAR](https://xormon.com/glossary-LPAR.php).
