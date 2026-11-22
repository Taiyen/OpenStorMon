---
title: Server Service Processor Monitoring
source: https://xormon.com/Server-service-procesor-monitoring.php
fetched: 2026-10-31
category: Servers / Virtualization
---

# Server Service Processor Monitoring

Server Service Processor

Tabs on this page: Cisco UCS, Dell iDRAC, Dell OpenManage, HPE OneView, HPE iLO, Lenovo XClarity, Supermicro BMC.

## Cisco UCS

Data is obtained from Cisco UCS management via its REST API.

#### Monitored scope

- Health status
- Power consumption
- Temperature
  - Ambient
  - PSU 1
  - PSU 2
- Server configuration:
  - UCS device
  - Chassis
  - Blade
  - Power Supply
  - Switch
- Blade:
  - CPU usage
  - Power supply usage
  - Temperature
- Chassis:
  - CPU usage
  - Power supply usage
  - Temperature

#### Examples

**Total CPU**

|  |
| --- |
| [Cisco UCS Server service processor monitoring: Summary](https://xormon.com/pics/server-monitoring/Cisco-UCS-monitoring-total.jpg) |

**Chassis CPU**

|  |
| --- |
| [Cisco UCS Server service processor monitoring: Chassis CPU](https://xormon.com/pics/server-monitoring/Cisco-UCS-monitoring-chasis-total-CPU.jpg) |

**Chassis power supply**

|  |
| --- |
| [Cisco UCS Server service processor monitoring: Chassis power supply](https://xormon.com/pics/server-monitoring/Cisco-UCS-monitoring-chasis-power-supply.jpg) |

**Health Status**

|  |
| --- |
| [Cisco UCS Server service processor monitoring: Health Status](https://xormon.com/pics/server-monitoring/Cisco-UCS-monitoring-health-status.jpg) |

**Configuration**

|  |
| --- |
| [Cisco UCS Server service processor monitoring: Configuration](https://xormon.com/pics/server-monitoring/Cisco-UCS-monitoring-cfg.jpg) |

## Dell OpenManage

Data is obtained from Dell OpenManage via its REST API.

#### Monitored scope

- Health status
- Power consumption
- Temperature
- Server configuration:
  - OpenManage
  - Chassis
  - Fibre Channel
  - Firmware inventory
  - HW inventory
- Chassis:
  - Power supply usage
  - Temperature

#### Examples

**Total**

|  |
| --- |
| [Dell OpenManage service processor monitoring: Total](https://xormon.com/pics/server-monitoring/Dell-OpenManage-monitoring-total.jpg) |

**Health Status**

|  |
| --- |
| [Dell OpenManage service processor monitoring: Health Status](https://xormon.com/pics/server-monitoring/Dell-OpenManage-monitoring-HealthStatus.jpg) |

**Configuration FW inventory**

|  |
| --- |
| [Dell OpenManage service processor monitoring: Configuration FW inventory](https://xormon.com/pics/server-monitoring/Dell-OpenManage-monitoring-configuration-FW-inventory.jpg) |

**Server summary**

|  |
| --- |
| [Dell OpenManage service processor monitoring: Server summary](https://xormon.com/pics/server-monitoring/Dell-OpenManage-monitoring-server-summary.jpg) |

**Temperature**

|  |
| --- |
| [Dell OpenManage service processor monitoring: Temperature](https://xormon.com/pics/server-monitoring/Dell-OpenManage-monitoring-temperature.jpg) |

## Supermicro BMC

Data is obtained from Supermicro via its REST API.

#### Monitored scope

- Health status
- Power consumption
- Temperature
  - PCH
  - CPU1
  - CPU2
  - System
- Server configuration:
  - Chassis
  - System
  - Service Processor

#### Examples

**Summary**

|  |
| --- |
| [Supermicro Server service processor monitoring: Summary](https://xormon.com/pics/server-monitoring/supermicro/Supermicro-monitoring-summary.jpg) |

**Power Supply**

|  |
| --- |
| [Supermicro Server service processor monitoring: Power Supply](https://xormon.com/pics/server-monitoring/supermicro/Supermicro-monitoring-power.jpg) |

**Temperature**

|  |
| --- |
| [Supermicro Server service processor monitoring: Temperature](https://xormon.com/pics/server-monitoring/supermicro/Supermicro-monitoring-temperature.jpg) |

**Configuration**

|  |
| --- |
| [Supermicro Server service processor monitoring: Configuration](https://xormon.com/pics/server-monitoring/supermicro/Supermicro-monitoring-configuration.jpg) |

**Health Status**

|  |
| --- |
| [Supermicro Server service processor monitoring: Health Status](https://xormon.com/pics/server-monitoring/supermicro/Supermicro-monitoring-healthstatus.jpg) |

## HPE OneView

Data is obtained from HPE OneView via its REST API.
To get all data via HPE OneView is required HPE iLO Advanced license.

#### Monitored scope

- Health status: Service Processor
- [Resource Utilization](https://xormon.com/server-service-processor-utilization-metrics.php)
  - CPU Physical Usage
- Power consumption total
- Inlet air temperature sensor
- Server configuration:
  - Chassis
  - System
  - Service Processor

#### Examples

**Health Status**

|  |
| --- |
| [Server service processor monitoring Configuration](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-3.jpg) |

**Configuration**

|  |
| --- |
| [Server service processor monitoring Configuration](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-2.jpg) |

**Total**

|  |
| --- |
| [Server service processor monitoring total](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-1.jpg) |

**Chassis summary**

|  |
| --- |
| [Server service processor monitoring Chassis summary](https://xormon.com/pics/server-monitoring/HPE-OneView-monitoring-4.jpg) |

## Lenovo XClarity

Data is obtained from Lenovo XClarity via its REST API.

#### Monitored scope

- Health status:
  - Chassis
  - System
  - Service Processor
- [Resource Utilization](https://xormon.com/server-service-processor-utilization-metrics.php)
  - CPU Physical Usage
  - Memory Bus Usage
  - I/O Bus Usage
- Power consumption total
- Each Power supply
- Temperature sensors:
  - CPU 1
  - CPU 2
  - System Board Exhaust Temp
  - System Board Inlet Temp
- Server configuration:
  - Chassis
  - System
  - Service Processor

## Dell iDRAC

Data is obtained from Dell iDRAC via its REST API.

#### Monitored scope

- Health status:
  - Chassis
  - System
  - Service Processor
- [Resource Utilization](https://xormon.com/server-service-processor-utilization-metrics.php)
  - CPU Physical Usage
  - Memory Bus Usage
  - I/O Bus Usage
- Power consumption total
- Each Power supply
- Temperature sensors:
  - CPU 1
  - CPU 2
  - System Board Exhaust Temp
  - System Board Inlet Temp
- Server configuration:
  - Chassis
  - System
  - Service Processor

#### Examples

|  |
| --- |
| [Dell iDRAC: Server service processor monitoring](https://xormon.com/pics/server-monitoring/Dell-iDRAC-example1.jpg) |

|  |
| --- |
| [Dell iDRAC: Server service processor monitoring](https://xormon.com/pics/server-monitoring/Dell-iDRAC-example2.jpg) |

## HPE iLO

Data is obtained from HPE iLO via its REST API.
Supported is iLO4 FW 2.30+, which was apparenty introduced on HPE gen9 servers.
Support for CPU Physical, IO Bus and Memory Bus graphs is from iLO5 1.40+.

#### Monitored scope

- Health status:
  - Chassis
  - System
  - Service Processor
- [Resource Utilization](https://xormon.com/server-service-processor-utilization-metrics.php)
  - CPU Physical Usage
  - Memory Bus Usage
  - I/O Bus Usage
- Power consumption total
- Each Power supply
- Temperature sensors:
  - 01-Inlet ambient
  - 02-CPU 1
  - 03-CPU 2
  - 27-Front ambient
- Server configuration:
  - Chassis
  - System
  - Service Processor

#### Examples

**Health Status**

|  |
| --- |
| [Server service processor monitoring health status](https://xormon.com/pics/monitoring/Server-service-processor-monitoring-health-status.jpg) |

**Power consumption**

|  |
| --- |
| [Server service processor monitoring Power consumption](https://xormon.com/pics/monitoring/Server-service-processor-monitoring-Power-consuption.jpg) |

**Power supply**

|  |
| --- |
| [Server service processor monitoring Power supply](https://xormon.com/pics/monitoring/Server-service-processor-monitoring-Power-supply.jpg) |

**Temperature**

|  |
| --- |
| [Server service processor monitoring Temperature](https://xormon.com/pics/monitoring/Server-service-processor-monitoring-Temperature.jpg) |

**Configuration**

|  |
| --- |
| [Server service processor monitoring Configuration](https://xormon.com/pics/monitoring/Server-service-processor-monitoring-Configuration.jpg) |
