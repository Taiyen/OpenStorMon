---
title: Proxmox Monitoring
source: https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring.php
fetched: 2024-11-24
category: Servers / Virtualization
---

# Proxmox Monitoring

Proxmox monitoring in XorMon uses read-only access to the Proxmox REST API. XorMon graphs CPU, memory, swap, CPU IO wait and OS disk capacity per node, CPU, CPU pressure, memory, data in MB/sec and network per VM, and storage capacity, with a topology of VMs, storage containers and storage pools.

## Which Proxmox metrics does XorMon collect for nodes, VMs and storage?

**For each Proxmox node, XorMon collects CPU %, CPU, memory, swap, CPU IO wait and OS disk capacity; for each VM, it collects CPU %, CPU, CPU pressure, memory, data in MB/sec and network; for storage, it collects capacity.**

The [Proxmox Topology](https://xormon.com/Proxmox-Topology.php) view shows the logical connections between virtual machines, storage containers and storage pools. The Change Tracker records changes to the CPUs, disk size, memory and status of Proxmox VMs. The VM migration chart tracks how Proxmox VMs migrate between physical servers and how the migration affected their CPU utilization.

Sources: [Proxmox monitoring](https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring.php), updated 2026-11-10, [Proxmox Topology](https://xormon.com/Proxmox-Topology.php), updated 2026-05-04, [Change Tracker](https://xormon.com/CFG-Tracker.php), updated 2026-10-19, and [VM migration](https://xormon.com/vm-migration.php), updated 2026-05-04.

## How does XorMon show Proxmox IO wait and CPU pressure?

**XorMon graphs CPU IO wait for each Proxmox node and CPU pressure for each VM, next to the VM data [throughput](https://xormon.com/glossary.php#term-throughput) in MB/sec.**

CPU pressure shows how much time tasks wait for the CPU, or for other resources such as memory or I/O, even when CPU usage looks low. The Linux Pressure page lists Proxmox hosts as supported by default.

Sources: [Proxmox monitoring](https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring.php), updated 2026-11-10, and [Linux Pressure](https://xormon.com/Linux-pressure.php), updated 2026-05-04.

## How does XorMon connect to Proxmox VE?

**XorMon uses read-only access to the Proxmox REST API to obtain performance and configuration data, from the XorMon host to Proxmox on port 8006 (TCP).**

The hypervisor table lists Proxmox VE under the KVM hypervisor, with the Proxmox VE manager as data source. The data frequency table lists the Cluster REST API as source for Proxmox, with a 1 minute sample rate and data collection every 20 minutes.

Sources: [Proxmox monitoring installation](https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring-installation.php), updated 2026-05-04, [Hypervisor monitoring](https://xormon.com/Hypervisor-monitoring.php), updated 2026-10-06, and [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04.

## Does XorMon check Proxmox health and VM availability?

**XorMon can ping Proxmox VMs to check their availability, presents the result in the UI and can send alerts.**

The Health Status dashboard covers all technologies that XorMon supports, and any metric that XorMon collects can be selected for alerting. The Resource Configuration Advisor, which supports Proxmox, verifies the CPU, memory and IO setup of VMs based on historical utilization data and points to potential configuration problems. When the Linux OS agent runs in a Proxmox VM, its data is mapped to the VM and its error logs are collected.

Sources: [Ping alerting](https://xormon.com/ping-test.php), updated 2026-09-17, [Health status](https://xormon.com/healthstatus.php), updated 2026-05-04, [Alerting](https://xormon.com/alerting.php), updated 2026-10-13, [Resource Configuration Advisor](https://xormon.com/Resource-Configuration-Advisor.php), updated 2026-10-28, [Linux agent](https://xormon.com/server/monitoring/Linux/Linux-agent.php), updated 2026-11-10, and [Error log monitoring](https://xormon.com/error-log-monitoring.php), updated 2026-10-19.

## Key points

- Uses read-only access to the Proxmox REST API.
- Per node: CPU, memory, swap, CPU IO wait and OS disk capacity; per VM: CPU, CPU pressure, memory, data and network; storage capacity.
- Topology of VMs, storage containers and storage pools, Change Tracker and VM migration chart.
- Ping checks of VM availability, alerting on any collected metric, Resource Configuration Advisor support.
- 1 minute sample rate, data collection every 20 minutes.

## Proxmox metrics and graph examples

|  |
| --- |
| [Proxmox monmitoring](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-node-CPU-total.jpg) |

### Collected Metrics

- #### Node

  - CPU %
  - CPU
  - Memory
  - Swap
  - CPU IO wait
  - OS Disk capacity
- #### VM

  - CPU %
  - CPU
  - CPU Preasure
  - Memory
  - Data MB/sec
  - Network
- #### Storage

  - Capacity

#### Examples

**VM CPU:**

|  |
| --- |
| [Proxmox monitoring : VM CPU](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-VM-CPU-total.jpg) |

**Storage free total:**

|  |
| --- |
| [Proxmox monitoring : Storage free total](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-storage-free-total.jpg) |

**VM summary:**

|  |
| --- |
| [Proxmox monitoring VM summary](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-VM-summaryl.jpg) |

**Storage Topology:**

|  |
| --- |
| [Proxmox monitoring : topology](https://xormon.com/pics/Proxmox-monitoring/Proxmox-monitoring-Topologyl.jpg) |
