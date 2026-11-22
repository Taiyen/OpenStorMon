---
title: Tape Library Monitoring
source: https://xormon.com/Tape-Library-monitoring.php
fetched: 2026-11-09
category: Backup / Tape
---

# Tape Library Monitoring

Tape Library

Tape library monitoring in XorMon tracks multi-vendor libraries (IBM, Quantum, Dell EMC, HPE, Fujitsu) for health, capacity and performance. It uses the REST API for IBM TS4k and Quantum, and SNMP for IBM TS2k and TS3k. It shows drive usage in time and, on IBM TS4k, environmental conditions: temperature, humidity.

## Which tape libraries does XorMon support?

**XorMon supports IBM TS4500 and TS4300 (IBM TS4k), IBM TS2k and TS3k, all Quantum Scalar libraries which have REST API available, and the Cybernetics VTL, plus rebrands of these libraries.**

Dell EMC ML3 libraries are IBM TS4300 rebrands, and HPE ESL G3 and Fujitsu Storage Scalar libraries are Quantum Scalar rebrands. Overland NEO 200s/400s G2, Dell PowerVault TL2000/TL4000 and Imation LR1200/LR1400 are IBM TS3100/3200 rebrands, monitored through SNMP. On the Cybernetics VTL, read through its REST API, XorMon monitors [data throughput](https://xormon.com/glossary.php#term-throughput), drive usage and capacity per logical library, virtual tape pool capacity usage, and [IOPS](https://xormon.com/glossary.php#term-iops), MB/sec, IO pending and temperature of physical disks and CYRAID arrays.

Sources: [Tape library monitoring scope below](https://xormon.com/Tape-Library-monitoring.php), updated 2026-11-09, and [Tape library installation](https://xormon.com/install-tape-library.php), updated 2026-10-13.

## What does XorMon monitor on IBM TS4500 and TS4300 tape libraries?

**XorMon obtains data from IBM TS4500 and TS4300 libraries via the tape library REST API and monitors health status (all HW components, event log), complete configuration, environmental conditions: temperature, humidity, and capacity total and compressed.**

Performance covers data read and write, compression rate, tape mounts, and tape export and import. XorMon also shows [drive usage in time](https://xormon.com/Tape-Drive-Usage-in-time.php), [topology](https://xormon.com/Tape-Topology.php) from drives to FC ports and from SAN switch ports to tape FC ports, frames (slots, I/O stations, power supplies, Ethernet ports), logical libraries (drives, FC and SAS ports, data cartridges), robotic accessors and cartridges.

Sources: [Tape library monitoring scope below](https://xormon.com/Tape-Library-monitoring.php), updated 2026-11-09, [Tape drive monitoring](https://xormon.com/Tape-Drive-Usage-in-time.php), updated 2026-09-10, and [Tape Topology](https://xormon.com/Tape-Topology.php), updated 2026-05-04.

## How does XorMon monitor IBM TS2k and TS3k tape libraries?

**IBM TS2k and TS3k tape libraries do not support REST API, so XorMon uses the SNMP protocol, which provides a more limited data set than for IBM TS4k.**

XorMon monitors configuration, health status, drive usage in time, drive configuration and slot configuration. The same scope applies to Overland NEO, Dell PowerVault and Imation libraries, which are IBM TS3100/3200 rebrands.

Sources: [Tape library monitoring scope below](https://xormon.com/Tape-Library-monitoring.php), updated 2026-11-09, and [Tape library installation](https://xormon.com/install-tape-library.php), updated 2026-10-13.

## Does XorMon support Quantum tape libraries?

**Yes. XorMon supports all Quantum Scalar libraries which have REST API available, and obtains data via the tape library REST API.**

It monitors health status (all HW components, event log), complete configuration, capacity total and compressed, and performance: data read, data write and tape mounts. It also shows drive usage in time, topology, logical libraries (configuration, capacity, drives, segments, elements) and the configuration of robots, I/O blades, magazines, ports, IE stations, towers and cartridges. HPE ESL G3 and Fujitsu Storage Scalar libraries are connected as Quantum Scalar.

Sources: [Tape library monitoring scope below](https://xormon.com/Tape-Library-monitoring.php), updated 2026-11-09, and [Tape library installation](https://xormon.com/install-tape-library.php), updated 2026-10-13.

## Key points

- Tracks multi-vendor tape libraries (IBM, Quantum, Dell EMC, HPE, Fujitsu) for health, capacity and performance, plus the Cybernetics VTL.
- REST API for IBM TS4k and Quantum Scalar; SNMP for IBM TS2k and TS3k, with a more limited data set.
- IBM TS4k: environmental conditions (temperature, humidity), compression rate, tape mounts, tape export and import.
- Drive usage in time for each drive and in total; topology for IBM TS4k, Quantum Scalar and the Cybernetics VTL.
- Rebrands: Dell EMC ML3 as IBM TS4300; HPE ESL G3 and Fujitsu Storage Scalar as Quantum Scalar; Overland NEO, Dell PowerVault and Imation as IBM TS3100/3200.

## Monitored scope by tape library vendor

Tabs on this page: Cybernetics, IBM TS4k, IBM TS2/3k, Quantum, Dell EMC², HPE, Fujitsu, Imation, Dell PowerVault, Overland NEO.

## Cybernetics

Data is obtained from Cybernetics VTP its REST API.

#### Monitored scope

- Health status
- Configuration
- Logical library:
  - Data thoughput
  - Drive usage
  - Capacity
- Virual Tape Pool:
  - Capacity usage
- Physical disk RAID:
  - Disk usage: IOPS, MB/sec, IO pending, tempterature
  - Disk capacity usage
  - CYRAID: array: IOPS, MB/sec, IO pending, tempterature
  - CYRAID: array capacity usage
- Virtual tape:
  - Configuration
  - Capacity usage
- Physical tape library:
  - Inventory: slots, occupied
  - Configuration

#### Examples

**Summary**

|  |
| --- |
| [Cybernetics VTL monitoring: Summary](https://xormon.com/pics/tape-library-monitoring/Cybernetics-VTL-monitoring-Summary.jpg) |

**Health status**

|  |
| --- |
| [Cybernetics VTL monitoring: Health status](https://xormon.com/pics/tape-library-monitoring/Cybernetics-VTL-monitoring-HealthStatus.jpg) |

**Disk usage**

|  |
| --- |
| [Cybernetics VTL monitoring: Disk usage](https://xormon.com/pics/tape-library-monitoring/Cybernetics-VTL-monitoring-disk-usage.jpg) |

**Topology**

|  |
| --- |
| [Cybernetics VTL monitoring: Topology](https://xormon.com/pics/tape-library-monitoring/Cybernetics-VTL-monitoring-Topology.jpg) |

## IBM TS2/3k

IBM TS2k and TS3k tape libraries do not support REST API.
Implementation is done through the SNMP protocol. Tape libraries however providing just limited set of data through that protocol, therefore persented data set is not so rich as for IBM TS4k.

#### Monitored scope

- Configuration
- Health status
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- Drive configuration
- Slot configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library 2/3k monitoring : summary](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-summary.jpg) |

**Drive usage**

|  |
| --- |
| [Tape Library 2/3k monitoring : drive usage](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-drives.jpg) |

## Overland NEO

Overland Storage NEO 200s/400s G2 are [IBM TS3100/3200](https://xormon.com/Tape-Library-monitoring.php#IBMTS2k) rebrands
Implementation is done through the SNMP protocol. Tape libraries however providing just limited set of data through that protocol.

#### Monitored scope

- Configuration
- Health status
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- Drive configuration
- Slot configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library 2/3k monitoring : summary](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-summary.jpg) |

**Drive usage**

|  |
| --- |
| [Tape Library 2/3k monitoring : drive usage](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-drives.jpg) |

## Dell PowerVault

Dell PowerVault TL2000/TL4000 are [IBM TS3100/3200](https://xormon.com/Tape-Library-monitoring.php#IBMTS2k) rebrands
Implementation is done through the SNMP protocol. Tape libraries however providing just limited set of data through that protocol.

#### Monitored scope

- Configuration
- Health status
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- Drive configuration
- Slot configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library 2/3k monitoring : summary](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-summary.jpg) |

**Drive usage**

|  |
| --- |
| [Tape Library 2/3k monitoring : drive usage](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-drives.jpg) |

## Imation

Imation LR1200/LR1400 are [IBM TS3100/3200](https://xormon.com/Tape-Library-monitoring.php#IBMTS2k) rebrands
Implementation is done through the SNMP protocol. Tape libraries however providing just limited set of data through that protocol.

#### Monitored scope

- Configuration
- Health status
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- Drive configuration
- Slot configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library 2/3k monitoring : summary](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-summary.jpg) |

**Drive usage**

|  |
| --- |
| [Tape Library 2/3k monitoring : drive usage](https://xormon.com/pics/tape-monitoring/IBM-TS-2000-monitoring-drives.jpg) |

## HPE

HPE ESL G3 tape libraries are supported.
Connect them as [Quantum Scalar](https://xormon.com/Tape-Library-monitoring.php#Quantum), they are rebrands.

## Fujitsu

Fujitsu Storage Scalar tape libraries are supported.
Connect them as [Quantum Scalar](https://xormon.com/Tape-Library-monitoring.php#Quantum), they are rebrands.

## Dell EMC²

Dell EMC² ML3 tape libraries are supported.
Connect them as [IBM TS 4300](https://xormon.com/Tape-Library-monitoring.php#IBM), they are rebrands.

## Quantum

The product supports all Quantum Scalar libraries which have REST API available.
Data is obtained from via tape library REST API.

#### Monitored scope

- Health status:
  - All HW components
  - Event log
- Configuration: complete configuration, all components
- Capacity total and compressed
- Performance
  - Data read
  - Data write)
  - Tape mounts
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- [Topology](https://xormon.com/Tape-Topology.php)
- Logical Libraries
  - Configuration
  - Capacity
  - Drives
  - Segments
  - Elements
- Robots: configuration
- I/O blades: configuration
- Magazines: configuration
- Ports: configuration
- IE Stations: configuration
- Towers: configuration
- Cartriges: configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library monitoring : summary](https://xormon.com/pics/tape-monitoring/Quantum-Scalar-Summary.jpg) |

**Drive usage in the time**

|  |
| --- |
| [Tape Library monitoring :drive usage](https://xormon.com/pics/tape-monitoring/Quantum-Scalar-drive-usage.jpg) |

**Health Status**

|  |
| --- |
| [Tape Library monitoring : health status](https://xormon.com/pics/tape-monitoring/Tape-library-health-status.jpg) |

## IBM TS4k

The product supports IBM TS4500 and TS4300 tape libraries.
Data is obtained from via tape library REST API.

#### Monitored scope

- Health status:
  - All HW components
  - Event log
- Configuration: complete configuration, all components
- Environmental conditions: temperature, humidity
- Capacity total and compressed
- Performance
  - Data (read/write)
  - Compression rate
  - Tape mounts
  - Tape Export, Import
- [Drive usage](https://xormon.com/Tape-Drive-Usage-in-time.php) in the time
- [Topology](https://xormon.com/Tape-Topology.php)
- Frame
  - Configuration
  - Slots
  - I/O Stations
  - Power supplies
  - Ethernet ports
- Logical Libraries
  - Configuration
  - Capacity
  - Drives
  - Ports: FC, SAS
  - Data Catrige
- Robotic Acessors
  - Configuration
- Cartrige
  - Configuration

#### Examples

**Summary**

|  |
| --- |
| [Tape Library monitoring : summary](https://xormon.com/pics/tape-monitoring/Tape-library-summary.jpg) |

**Drive usage in the time**

|  |
| --- |
| [Tape Library monitoring :drive usage](https://xormon.com/pics/tape-monitoring/Tape-library-drive-usage.jpg) |

**Health Status**

|  |
| --- |
| [Tape Library monitoring : health status](https://xormon.com/pics/tape-monitoring/Tape-library-health-status.jpg) |
