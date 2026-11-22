---
title: HPE Morpheus Monitoring
source: https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring.php
fetched: 2026-04-28
category: Servers / Virtualization
---

# HPE Morpheus Monitoring

HPE Morpheus VM Essentials

HPE Morpheus VM Essentials monitoring in XorMon uses the HPE VME Manager REST API to collect data. XorMon graphs CPU, memory and storage capacity for the appliance, and CPU, memory, storage used, network and disk IOPS for clusters, hosts, instances and VMs, with swap for hosts and configuration changes in the Change Tracker.

## Which HPE Morpheus VME metrics does XorMon collect?

**For the HPE VME appliance, XorMon collects CPU, memory and storage capacity; for each cluster, instance and VM, it collects CPU, memory, storage used, network and disk [IOPS](https://xormon.com/glossary.php#term-iops); for each host, it adds swap.**

This page shows graph examples for cluster CPU, cluster IO, host CPU, cluster storage usage and a VM summary. The Change Tracker records configuration changes of the HPE Morpheus VME appliance, clouds, clusters, datastores, hosts, instances, networks, resource pools, VMs and volumes.

Sources: [HPE Morpheus VM Essentials monitoring](https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring.php), updated 2026-11-10, and [Change Tracker](https://xormon.com/CFG-Tracker.php), updated 2026-10-19.

## Which hypervisor does HPE Morpheus VM Essentials use in XorMon?

**The XorMon hypervisor table lists HPE Morpheus VM Essentials under the KVM hypervisor, with the HPE Morpheus VM Essentials Manager as the XorMon data source.**

XorMon does not monitor KVM hypervisors directly: it monitors the virtualization layer above KVM and provides detailed performance and configuration statistics per KVM host from that layer. Other virtualizations built on the KVM stack in the same table include Proxmox VE, oVirt, OLVM, Red Hat Virtualization and OpenShift.

Sources: [Hypervisor monitoring](https://xormon.com/Hypervisor-monitoring.php), updated 2026-10-06, and [KVM monitoring](https://xormon.com/KVM-monitoring.php), updated 2026-10-06.

## How does XorMon connect to HPE Morpheus VME Manager?

**XorMon uses the HPE VME Manager REST API to collect data, through a dedicated user.**

The data frequency table lists the Manager REST API as the HPE Morpheus source, with a 1 minute sample rate and data collection every 20 minutes.

Sources: [HPE Morpheus VM Essentials installation](https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring-installation.php), updated 2026-07-26, and [Data frequency](https://xormon.com/data-frequency.php), updated 2026-05-04.

## Which HPE Morpheus VM Essentials dashboard metrics does XorMon graph?

**XorMon graphs CPU Mean and CPU Hot Spot Host for each cluster, and these metrics match the CPU gauges on the Morpheus cluster dashboard.**

CPU Mean is the average CPU utilisation across all hosts in the cluster, and CPU Hot Spot Host is the CPU utilisation of the busiest host in the cluster at that moment. For the appliance, XorMon separates the CPU consumed by the Morpheus application (JVM and its services) from the CPU consumed by the entire appliance, and graphs the JVM heap utilization next to the appliance system memory utilization.

Sources: [HPE Morpheus metrics](https://xormon.com/HPE-Morpheus-monitoring-metrics.php), updated 2026-07-26.

## Key points

- Collects data through the HPE VME Manager REST API.
- Appliance: CPU, memory and storage capacity; clusters, instances and VMs: CPU, memory, storage used, network and disk IOPS; hosts add swap.
- Cluster CPU Mean and CPU Hot Spot Host match the CPU gauges on the Morpheus cluster dashboard.
- Listed under the KVM hypervisor, with the HPE Morpheus VM Essentials Manager as data source.
- 1 minute sample rate, data collection every 20 minutes.

## HPE Morpheus VM Essentials metrics and graph examples

|  |
| --- |
| [HPE Morpheus VME monmitoring summary](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-summary.jpg) |

### Collected Metrics

- #### Appliance

  - CPU
  - Memory
  - Storage capacity
- #### Cluster

  - CPU
  - Memory
  - Storage used
  - Network
  - Disk IOPS
- #### Host

  - CPU
  - Memory
  - Swap
  - Storage used
  - Network
  - Disk IOPS
- #### Instance

  - CPU
  - Memory
  - Storage used
  - Network
  - Disk IOPS
- #### VM

  - CPU
  - Memory
  - Storage used
  - Network
  - Disk IOPS

#### Examples

**Cluster CPU:**

|  |
| --- |
| [HPE Morpheus VME monitoring : Cluster CPU](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-CPU-cluster.jpg) |

**Cluster IO:**

|  |
| --- |
| [HPE Morpheus VME monitoring : Cluster IO](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-IO-cluster.jpg) |

**Host CPU:**

|  |
| --- |
| [HPE Morpheus VME monitoring : Host CPU](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-CPU-host.jpg) |

**Cluster storage usage:**

|  |
| --- |
| [HPE Morpheus VME monitoring : storage`](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-storage-usage.jpg) |

**VM summary:**

|  |
| --- |
| [HPE Morpheus VME monitoring : VM](https://xormon.com/pics/HPE-VME-performance-monitoring/HPE-Morpheus-VME-VM-summary.jpg) |
