---
title: IBM Power CPU Monitoring
source: https://xormon.com/IBM-Power-CPU-monitoring.php
fetched: 2026-11-09
category: Servers / Virtualization
---

# IBM Power CPU Monitoring

IBM Power CPU monitoring

IBM Power CPU monitoring in XorMon graphs CPU at LPAR, server and shared CPU pool level. XorMon reads the data from the HMC REST API and shows CPU Phys, CPU Usage, CPU Virtual and CPU Entitled for each LPAR, plus Max, Allocated, LPAR Entitled, Reserved and Phys for each shared CPU pool.

## Which CPU metrics does XorMon monitor on IBM Power servers and LPARs?

**XorMon monitors four CPU metrics on LPAR, server and shared CPU pool level: CPU Phys, CPU Usage, CPU Virtual and CPU Entitled.**

CPU Phys is the CPU physical allocation to the LPAR. CPU Usage is the real OS level CPU usage, CPU physical minus CPU idle cycles. CPU Virtual is the number of virtual CPUs and CPU Entitled the entitled CPU allocated for the LPAR.

Sources: [IBM Power CPU monitoring](https://xormon.com/IBM-Power-CPU-monitoring.php), updated 2026-11-09, and [IBM Power monitoring](https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-System-AIX-performance-monitoring.php), updated 2026-11-07.

## What is an IBM Power LPAR?

**An [LPAR](https://xormon.com/glossary-LPAR.php) (logical partition) lets one physical IBM Power server run as several independent servers, each with its own subset of processors, memory and I/O devices and its own operating system.**

The operating system of an LPAR is AIX, IBM i, Linux or Virtual I/O Server. XorMon collects LPAR data through the HMC REST API for AIX, IBM i, VIOS and Linux on Power LPARs, and OS agents in AIX, VIOS and Linux on Power LPARs add operating system metrics.

Sources: [LPAR glossary entry](https://xormon.com/glossary-LPAR.php), updated 2026-11-05, and [IBM Power monitoring](https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-System-AIX-performance-monitoring.php), updated 2026-11-07.

## What do the IBM Power shared CPU pool graphs show?

**Shared CPU Pool graphs show five metrics: Max, Allocated, LPAR Entitled, Reserved and Phys.**

Max is the maximum available for the [shared CPU pool](https://xormon.com/glossary-Shared-processor-pool.php), a configuration parameter of the pool; Allocated is the number of CPUs available in the server for CPU sharing; LPAR Entitled is the sum of the entitled CPU of all LPARs in the pool; Reserved is the reserved CPU in the pool configuration; Phys is the CPU Phys usage. The page shows two examples: Max equal to Allocated, and Max greater than Allocated, where only 7 CPUs are available for the shared CPU pools.

Sources: [IBM Power CPU monitoring](https://xormon.com/IBM-Power-CPU-monitoring.php), updated 2026-11-09, and [Shared processor pool glossary entry](https://xormon.com/glossary-Shared-processor-pool.php), updated 2026-11-05.

## How does XorMon show an IBM Power LPAR with dedicated CPUs?

**If an LPAR is in CPU dedicated mode with keep idle procs, CPU Phys is equal to CPU Virtual and is a flat line in the graph.**

In the example on this page, Phys, Virtual and Entitled are flat lines at 4 cores, and the same LPAR appears with 4 CPU cores in the LPAR aggregated CPU Phys graph. In the server CPU Total graph, Phys is much higher than Usage because of this LPAR.

Sources: [IBM Power CPU monitoring](https://xormon.com/IBM-Power-CPU-monitoring.php), updated 2026-11-09.

## Key points

- Graphs CPU Phys, CPU Usage, CPU Virtual and CPU Entitled at LPAR, server and shared CPU pool level.
- Shared CPU Pool graphs show Max, Allocated, LPAR Entitled, Reserved and Phys.
- An LPAR in CPU dedicated mode with keep idle procs shows CPU Phys equal to CPU Virtual.
- Reads the HMC REST API for AIX, IBM i, VIOS and Linux on Power LPARs.
- Open source license (GPL v3).

## CPU metrics and graph examples

Tabs on this page: LPAR, CPU Shared Pool.

## CPU Shared Pool

Explanation of metric visible in Shared CPU Pool graphs:

- **Max**: Maximum available for that CPU Pool, configuartion parametr of the Pool
- **Allocated**: number of CPUs which are available in the server for CPU Sharing purposes
- **LPAR Entitled**: Entitled CPU summary of all LPARs in that Pool
- **Reserved**: reserved CPU in the Pool configuration
- **Phys**: CPU Phys usage

Example where Max == Allocated, means there is CPU resources for Shared CPU Pools:

|  |
| --- |
| [IBM Power CPU monitoring - Shared CPU Pools](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-Shared-CPU-Pools-new.jpg) |

Example where Max > Allocated, means there is only 7 CPU available for Shared CPU Pools:

|  |
| --- |
| [IBM Power CPU monitoring - Shared CPU Pools 1](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-Shared-CPU-Pools-new1.jpg) |

## LPAR

XorMon monitoring on LPAR, Server and Shared CPU Pool level these CPU metrics

- **CPU Phys**: CPU physical allocation to LPAR, it is what you can see in LPAR2RRD
- **CPU Usage**: real OS level CPU usage = "CPU physical" - "CPU idle cycles"
- **CPU Virtual**: number of virtual CPUs allocated for the LPAR- **CPU Entitled**: entitled CPU allocated for the LPAR

|  |
| --- |
| [IBM Power CPU monitoring](https://xormon.com/pics/server-monitoring/IBM-Power-CPU-monitoring.jpg) |

#### LPAR in CPU dedicated mode

If a LPAR is in CPU dedicated mode with **keep idle procs** then "CPU Phys" is equal "CPU Virtual" and it is a flat line in the graph.
Similary server "CPU Phys" contains

**LPAR CPU dedicated example**
You can see that "Phys", "Virtual" and "Entitled" are flat lines, 4 Cores

|  |
| --- |
| [LPAR CPU dedicated example monitoring](https://xormon.com/pics/server-monitoring/IBM-Power-CPU-monitoring-LPAR-dedicated.jpg) |

**LPAR CPU dedicated: aggregated example**
"CPU Phys" LPAR aggregated graph, you can see there same LPAR as above with 4 CPU cores

|  |
| --- |
| [LPAR CPU dedicated: aggregated exampl  monitoring](https://xormon.com/pics/server-monitoring/IBM-Power-CPU-monitoring-LPAR-dedicated-agg.jpg) |

**LPAR CPU dedicated: Server CPU Total**
You can see that "Phys" is much higher than "Usage" due to a LPAR with 4 CPU dedicated in "keep idle procs" mode

|  |
| --- |
| [LPAR CPU dedicated: Server CPU Total monitoring](https://xormon.com/pics/server-monitoring/IBM-Power-CPU-monitoring-LPAR-dedicated-server.jpg) |

New to the terms used on this page? See the glossary entries for [LPAR](https://xormon.com/glossary-LPAR.php) and [shared processor pool](https://xormon.com/glossary-Shared-processor-pool.php).
