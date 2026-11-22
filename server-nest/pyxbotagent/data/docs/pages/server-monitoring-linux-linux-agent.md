---
title: Linux Agent
source: https://xormon.com/server/monitoring/Linux/Linux-agent.php
fetched: 2024-11-24
category: Servers / Virtualization
---

# Linux Agent

Linux monitoring

|  |
| --- |
| [Linux  monitoring](https://xormon.com/pics/Linux/monitoring/Linux-monitoring-summary.jpg) |

Linux is monitored via the OS agent
If it is being monitored under virtualisation technologies such as VMware, Proxmox, IBM Power Systems, RHV, oVirt, OLVM or Nutanix, then the Linux OS agent data is mapped to the virtual machine (VM).

#### OS agent metrics and features

- OS CPU usage of user/sys/IO wait/idle in %
- CPU queue: load average, blocked processes
- Memory usage of used/FS cache/free memory in MB
- Paging rate in MB/sec
- Paging space usage in %
- SAN (FC adapters ) throughput per adapter
  - data in MB/sec
  - IO/sec
  - response time (latency)
  - error
- LAN (ethernet) throughput per adapter
  - data in MB/sec
  - packet count
  - error- Total IO throughput (Linux)
    - IOPS
    - Data in MB/sec
    - response time (latency)
- Filesystem capacity usage
- [SAN multipath](https://xormon.com/multipath.php) monitoring
- [JOB TOP](https://xormon.com/job-top.php), CPU and Memory tracking of running processes visually over time
- [ZFS cfg & performance](https://xormon.com/Linux-ZFS-monitoring.php)
- [NFS performance](https://xormon.com/NFS-monitoring.php)
- [Filesystem usage](https://xormon.com/filesystem-monitoring.php)
- [Error log](https://xormon.com/error-log-monitoring.php)
- [Logical Volume Manager](https://xormon.com/Logical-Volume-Manager.php)
- [CPU/IO/Mem pressure](https://xormon.com/Linux-pressure.php)
- [NVIDIA GPU](https://xormon.com/Linux-NVIDIA-GPU-monitoring.php)
- [Process list snapshot](https://xormon.com/Process-list-snapshot.php)

#### Operating systems

- Linux on Power
- Linux x86
- Linux ARM

#### Implementation

There is XorMon daemon listening on the host where XorMon server is running on port [**8162**](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=lpar#LPAR2RRD_project).
Each LPAR has an agent installed. This agent collect every minute data and saves it into a temporary file.

The agent contacts the XorMon server randomly every 10-20 minutes and sends all locally stored data for that period.

There are 2 [agents](https://xormon.com/install-agent.php), new XorMon agent (preferable one) which being further developed and older LPAR2RRD agent.

#### Agent prerequisites

- It may run under any user account, it does not need any special privileges in the OS.
- Opened TCP communication between each LPAR and XorMon server on port [8162](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=lpar#LPAR2RRD_project).
- Connections are initiated from the agent side only.

#### Examples

**Latency:**

|  |
| --- |
| [Linux  monitoring : Latency](https://xormon.com/pics/Linux/monitoring/Linux-monitoring-latency.jpg) |

**JOB CPU:**

|  |
| --- |
| [Linux  monitoring : JOB CPU](https://xormon.com/pics/Linux/monitoring/Linux-monitoring-job-CPU.jpg) |

**Topology:**

|  |
| --- |
| [Linux  monitoring : topology](https://xormon.com/pics/Linux/monitoring/Linux-monitoring-topology.jpg) |

#### Metric list

|  |  |
| --- | --- |
| OS CPU | CPU sys, user, IO wait |
| CPU queue | Load avrg, Blocked processes |
| [JOB](https://xormon.com/job-top.php) | CPU, Memory |
| Memory usage | Used, FS cache |
| LAN (ethernet adapters) | MB/sec, packet count |
| SAN (FC adapters) | MB/sec, packets/sec, Latency |
| Paging space usage | Usage in % |
| Paging rate | MB/sec |
| [Filesystem usage](https://xormon.com/filesystem-monitoring.php) | Usage in %, GB |
| [Error log](https://xormon.com/error-log-monitoring.php) | dmesg |
| [LVM](https://xormon.com/Logical-Volume-Manager.php) | filesystem, VG, LV, disk, storage, volume |
| [Disk multipath](https://xormon.com/multipath.php) | disk |
| [NFS performance](https://xormon.com/NFS-monitoring.php) | data, IOPS, retrans, latency, error, queue |
| [ZFS performance](https://xormon.com/Linux-ZFS-monitoring.php) | Pool, VDEV, Cache, Disk |
