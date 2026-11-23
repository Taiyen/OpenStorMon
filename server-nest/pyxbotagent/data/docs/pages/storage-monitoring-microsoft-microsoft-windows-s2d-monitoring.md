---
title: Microsoft Windows S2D Monitoring
source: https://xormon.com/storage/monitoring/Microsoft/Microsoft-Windows-S2D-monitoring.php
fetched: 2025-10-01
category: Storage
---

# Microsoft Windows S2D Monitoring

S2D monitoring

S2D monitoring in XorMon covers Microsoft Storage Spaces Direct (S2D), an agent based solution: as soon as the Windows agent is installed, performance and configuration data is collected automatically. XorMon, open source under GPL v3, graphs IOPS, data throughput in MB/sec and latency per volume and per physical drive, plus volume capacity.

## How does XorMon connect to Microsoft S2D on Windows Server?

**Microsoft Storage Spaces Direct (S2D) is the agent based solution: as soon as you install the Windows agent, XorMon collects S2D performance and configuration data automatically.**

The agent sends its data over TCP port 8162, on connections initiated from the agent server to the XorMon server. S2D monitoring requires Windows Server 2019 or later, with S2D performance history enabled, which is the default. The same single Windows OS agent also monitors stand-alone Windows servers and Hyper-V.

Sources: [installation steps below](https://xormon.com/storage/monitoring/Microsoft/Microsoft-Windows-S2D-monitoring.php), updated 2026-11-11, [Hyper-V installation](https://xormon.com/Microsoft-Windows-Hyper-V-monitoring.php), updated 2026-05-14, and [MS Windows, Hyper-V monitoring](https://xormon.com/server/monitoring/Hyper-V/Hyper-V-performance-monitoring.php), updated 2026-11-02.

## Which S2D storage metrics does XorMon monitor?

**XorMon graphs [IOPS](https://xormon.com/glossary.php#term-iops), [data throughput](https://xormon.com/glossary.php#term-throughput) in MB/sec and [latency](https://xormon.com/glossary.php#term-storage-latency) per S2D volume and per physical drive, plus volume capacity.**

The Microsoft tab of the feature matrix lists the same metrics in one column, Storage Spaces Direct (S2D). The feature matrix with all metrics, Windows server tab, splits IO, data and latency into read and write, and adds free, used and total capacity for S2D volumes and for the S2D cluster. Microsoft S2D appears among the supported storage systems on the storage monitoring page.

Sources: [monitored metrics below](https://xormon.com/storage/monitoring/Microsoft/Microsoft-Windows-S2D-monitoring.php), updated 2026-11-11, [Feature matrix](https://xormon.com/feature-matrix.php), Microsoft tab, [Feature matrix with all metrics](https://xormon.com/feature-matrix-all.php), Windows server tab, and [Storage monitoring](https://xormon.com/Storage-performance-monitoring.php), updated 2026-11-07.

## Is XorMon free for S2D monitoring?

**Yes: XorMon is released under the GNU GPL v3 and free to download, and its free edition has no registration and no time limit.**

Both editions ship from the same codebase. The Enterprise edition removes device limits, unlocks advanced features and adds the support contract.

Sources: [Support and editions](https://xormon.com/support-ng.php).

## Key points

- Monitors Microsoft Storage Spaces Direct (S2D) through the Windows agent, which collects performance and configuration data automatically.
- Requires Windows Server 2019 or later, with S2D performance history enabled.
- Volume: IOPS, data throughput in MB/sec, latency and capacity.
- Physical drive: IOPS, data throughput in MB/sec and latency.
- Free edition with no registration and no time limit, open source license (GPL v3).

## Installation and configuration for Microsoft S2D

Microsoft Storage Spaces Direct (S2D) is the agent based solution.
As soon as you install the [Windows agent](https://xormon.com/Microsoft-Windows-Hyper-V-monitoring.php), performance and configuration data will be collected automatically

![Windows / Hyper-V monitoring schema](https://xormon.com/pics/Hyper-V-performance-monitoring/Hyper-V-performance-monitoring.jpg)

#### S2D prerequisites

1. Microsoft Winndows Server 2019+
2. LPAR2RRD Windows agent 8.0.0+
3. Performance history enabled (enabled by default) [docs.microsoft.com/en-us/windows-server/storage/storage-spaces/performance-history](https://docs.microsoft.com/en-us/windows-server/storage/storage-spaces/performance-history)

#### Monitored metrics

- Volume IOPS
- Volume Data MB/sec
- Volume Latency
- Volume Capacity
- PhysicalDisk(Drive) IOPS
- PhysicalDisk(Drive) Data MB/sec
- PhysicalDisk(Drive) Latency

#### Examples

|  |
| --- |
| [Microsoft Storage Spaces Direct (S2D) monitoring](https://xormon.com/pics/server-monitoring/Microsoft-Windows-S2D-monitoring-1.jpg) |

|  |
| --- |
| [Microsoft Storage Spaces Direct (S2D) monitoring](https://xormon.com/pics/server-monitoring/Microsoft-Windows-S2D-monitoring-2.jpg) |

For other vendors, see [multi-vendor storage monitoring](https://xormon.com/Storage-performance-monitoring.php) in XorMon.
