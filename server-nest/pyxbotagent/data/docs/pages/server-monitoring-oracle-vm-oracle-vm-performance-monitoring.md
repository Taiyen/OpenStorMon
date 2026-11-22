---
title: Oracle VM Performance Monitoring
source: https://xormon.com/server/monitoring/Oracle-VM/Oracle-VM-performance-monitoring.php
fetched: 2024-11-24
category: Servers / Virtualization
---

# Oracle VM Performance Monitoring

Oracle VM Monitoring

Oracle VM monitoring tracks the CPU, memory, network and storage use of Oracle VM clusters, servers and virtual machines. XorMon, open source under GPL v3, monitors Oracle VM 3.3 and 3.4 on SPARC and x86 platforms, collects all data from Oracle VM Manager over its REST API, and graphs CPU, memory utilization, LAN and storage throughput.

## Which Oracle VM versions and platforms does XorMon monitor?

**XorMon supports Oracle VM 3.3 and 3.4 on SPARC and x86 platforms, and monitors three components: clusters, servers and virtual machines.**

The Oracle VM tab of the [feature matrix](https://xormon.com/feature-matrix.php) adds Oracle VM Manager itself as a level for aggregated graphs. In the edition table, the free version covers an unlimited number of Oracle VM Managers, clusters, hosts and VMs, with statistics per cluster, host and VM. The XorMon hypervisor table also names other Oracle platforms: Oracle Linux Virtualization Manager (OLVM), monitored with [RHV and oVirt](https://xormon.com/server/monitoring/oVirt/oVirt-RedHat-Virtualization-performance-monitoring.php), and Oracle VM Server for SPARC, with the Solaris CDOM/LDOM host as its data source; the [Solaris monitoring](https://xormon.com/server/monitoring/Solaris/Solaris-sparc-x86-performance-monitoring.php) page covers LDOMs and control domains with OS agents.

Sources: [Oracle VM installation](https://xormon.com/server/monitoring/Oracle-VM/OracleVM-monitoring-installation.php), updated 2026-10-12, [Feature matrix](https://xormon.com/feature-matrix.php), [Enterprise support](https://xormon.com/support-ng.php), [Hypervisor monitoring](https://xormon.com/Hypervisor-monitoring.php), updated 2026-10-06, [RHV monitoring](https://xormon.com/server/monitoring/oVirt/oVirt-RedHat-Virtualization-performance-monitoring.php), updated 2026-11-02, and [Solaris monitoring](https://xormon.com/server/monitoring/Solaris/Solaris-sparc-x86-performance-monitoring.php), updated 2026-10-31.

## How does XorMon collect data from Oracle VM Manager?

**XorMon reads all Oracle VM data from Oracle VM Manager through its REST API: the XorMon host connects to every Oracle VM Manager host over HTTPS on port 7002.**

Oracle VM does not support role based access, so XorMon uses the admin user; a separate user, for example xormon, can be created, but it needs admin rights as well. The manager is added in the XorMon UI under Settings, Device, Server Virtualization, Oracle VM, New, and its Test must show OK. The procedure then says to wait about one hour and refresh the browser cache with Ctrl-F5. The data frequency table lists a 1 minute sample rate and a 20 minute data collection interval for Oracle VM.

Sources: [Oracle VM installation](https://xormon.com/server/monitoring/Oracle-VM/OracleVM-monitoring-installation.php), updated 2026-10-12, [XorMon deployment](https://xormon.com/install-ng.php), and [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04.

## Which Oracle VM metrics does XorMon graph?

**XorMon graphs CPU, memory utilization, LAN throughput in MB/sec and storage throughput in MB/sec for Oracle VM.**

In the feature matrix, CPU and CPU in % are graphed per server and per VM, memory per server and per VM, and memory in % per server. CPU and memory are also aggregated per Oracle VM Manager and per cluster, and disk usage and network graphs exist at all four levels: manager, cluster, server and VM.

Source: [Feature matrix](https://xormon.com/feature-matrix.php).

## How does XorMon track Oracle VM configuration changes and alert on metrics?

**The Change Tracker watches Oracle VM configuration items, and XorMon alerting can set a threshold on any metric the tool collects.**

Watched items are the BIOS version per server, and the CPU count, domain type, memory and operating system per VM. Changes are logged approximately every hour, when the application saves a snapshot of the architecture, and are listed in Settings, Change Tracker and on the configuration pages. Performance alerts can be created for all configured devices once email groups are defined, and email alerts include graphs by default. Oracle VM servers and VMs can be placed in custom groups, which can have their own alerts, reports and exports.

Sources: [Change Tracker](https://xormon.com/CFG-Tracker.php), updated 2026-10-19, [Alerting](https://xormon.com/alerting.php), updated 2026-10-13, and [Custom groups](https://xormon.com/custom_groups.php), updated 2026-05-04.

## Key points

- Supports Oracle VM 3.3 and 3.4 on SPARC and x86, with cluster, server and VM components.
- Reads all data from Oracle VM Manager over its REST API, on HTTPS port 7002, with an admin user.
- Graphs CPU, memory utilization, LAN throughput and storage throughput, aggregated per manager and cluster.
- 1 minute sample rate and 20 minute data collection in the data frequency table.
- Change Tracker, threshold alerts on any collected metric, free open source license (GPL v3).

## Oracle VM monitored components and metrics

XorMon supports monitoring of Sparc and x86 platforms.

OVM 3.3, 3.4 and newer are supported.
All data is collected from OracleVM manager.

|  |
| --- |
| [OracleVM monitoring schema](https://xormon.com/pics/Oracle-monitoring/Oracle-VM-performance-monitoring.jpg) |

### Monitored Components

- Cluster
- Server
- VM

### Monitored Metrics

- CPU
- Memory utilization
- LAN throughput MB/sec
- Storage throughput MB/sec
