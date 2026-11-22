---
title: LAN Performance Monitoring
source: https://xormon.com/LAN-performance-monitoring.php
fetched: 2026-11-06
category: LAN
---

# LAN Performance Monitoring

Network monitoring

Tabs on this page: Summary, Cisco Firewall, F5 Big-IP, Fortinet FortiGate, HPE Juniper, Palo Alto.

## F5 Big-IP

F5 Big-IP is monitored via its REST API.

##### Virtual Server

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Connection: active, rate
- Connection duration

##### Pool

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Connection active, rate
- Member: active, available

##### Pool member

- Data throughput [MB/sec, Mbit/sec]
- Connection active, rate

##### Node

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Connection: active, rate

##### Port

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error: error, discard

##### Port Channel

- Data throughput [MB/sec, Mbit/sec]
- Packets

##### VLAN

- Data throughput [MB/sec, Mbit/sec]

##### System

- CPU
- Memory

##### Examples

**Total**:

|  |
| --- |
| [F5 Big-IP monitoring : Total](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-total.jpg) |

**Health Status**:

|  |
| --- |
| [F5 Big-IP monitoring : Health Status](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-health-status.jpg) |

**Configuration**:

|  |
| --- |
| [F5 Big-IP monitoring : Configuration](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-configuration.jpg) |

**Topology**:

|  |
| --- |
| [F5 Big-IP monitoring : Topology](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-Topology.jpg) |

**Virtual Server**:

|  |
| --- |
| [F5 Big-IP monitoring Virtual Server:](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-VirtualServer.jpg) |

**Pool**:

|  |
| --- |
| [F5 Big-IP monitoring : Pool](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-Pool.jpg) |

**Port**:

|  |
| --- |
| [F5 Big-IP monitoring : Port](https://xormon.com/pics/LAN-monitoring/F5-BigIP-monitoring-Portl.jpg) |

## Palo Alto

Palo Alto is monitored via its REST API.

### Monitoring scope

##### Port

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error
- Discard

##### Port Channel

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error
- Discard

##### VLAN

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error
- Discard

##### VSYS

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error
- Discard

##### Tunnel Interface

- Data throughput [MB/sec, Mbit/sec]
- Packets
- Error
- Discard

##### VPN Tunnel

- Data throughput [MB/sec, Mbit/sec]
- Packets

##### Global Protect

- Tunnels
- Used %
- Users
- Auth Failures

##### High Availability

- State
- Link-up in %
- Role changer

##### Data Plane

- CPU in %
- Packet buffer in %
- Descriptor packet in %
- Descriptor on-chip in %
- Packet processing lookup in %
- Packet processing fast path in %
- Packet processing slow path in %

##### Sensors

- Temperature
- Fan

##### NAT Pool

- Used in %
- Used addresses/ports

##### Routing peer

- Peer up
- Prefix received
- Updates/s
- Flap events

##### Examples

**Summary**:

|  |
| --- |
| [F5 Big-IP monitoring : Summary](https://xormon.com/pics/LAN-monitoring/Palo-Alto-monitoring-summary.jpg) |

**Configuration**:

|  |
| --- |
| [F5 Big-IP monitoring : Configuration](https://xormon.com/pics/LAN-monitoring/Palo-Alto-monitoring-cfg.jpg) |

**Topology**:

|  |
| --- |
| [F5 Big-IP monitoring : Topology](https://xormon.com/pics/LAN-monitoring/Palo-Alto-monitoring-topology.jpg) |

**Port**:

|  |
| --- |
| [F5 Big-IP monitoring : Port](https://xormon.com/pics/LAN-monitoring/Palo-Alto-monitoring-Port.jpg) |

**VSYS**:

|  |
| --- |
| [F5 Big-IP monitoring : VSYS](https://xormon.com/pics/LAN-monitoring/Palo-Alto-monitoring-VSYS.jpg) |

## HPE Juniper

|  |
| --- |
| [HPE Juniper monitoring : Summary](https://xormon.com/pics/LAN-monitoring/HPE-Juniper-monitoring-Summary.jpg) |

##### Monitoring scope

- Total:
  - Data throughput [MB/sec, Mbit/sec]
  - Packets
  - Error
  - Discard
- Port:
  - Data throughput [MB/sec, Mbit/sec]
  - Packets
  - Error
  - Discard
- CPU
- Memory
- Health status
- Configuration

##### Examples

**CPU usage**:

|  |
| --- |
| [HPE Juniper monitoring : CPU](https://xormon.com/pics/LAN-monitoring/HPE-Juniper-monitoring-CPU.jpg) |

**Memory usage**:

|  |
| --- |
| [HPE Juniper monitoring : memory](https://xormon.com/pics/LAN-monitoring/HPE-Juniper-monitoring-Memory.jpg) |

**Port health status**:

|  |
| --- |
| [HPE Juniper monitoring : port health status](https://xormon.com/pics/LAN-monitoring/HPE-Juniper-monitoring-Port-health-status.jpg) |

**Port configuration**:

|  |
| --- |
| [HPE Juniper monitoring : port configuration](https://xormon.com/pics/LAN-monitoring/HPE-Juniper-monitoring-Port-configuration.jpg) |

## Cisco Firewall

##### Supported models

- Cisco ASA 5500 Series
- Cisco ASA 5500-X Series
- Cisco Firepower 1000 Series (FPR1010, FPR1120, FPR1140, FPR1150, ...)
- Cisco Firepower 2100 Series
- Cisco Firepower 4100 Series
- Cisco Firepower 9300 Series
- Cisco Secure Firewall appliances
- Firepower Threat Defense (FTD) deployments

##### Supported technology

- Port-Channel
- VLAN
- Physical ports
- HA interface (Active/Standby failover)

##### Monitored metrics

##### Interface metrics

- Data throughput [MB/sec, Mbit/sec]
- Link utilization [%]
- Packets throughput [packet/sec]
- Error packets [packet/sec]
- Discarded packets [packet/sec]

##### System metrics

- CPU usage [%]
- Memory usage [%]

##### Firewall metrics

- Active connections
- Connection rate [conn/sec]
- Max connections
- Half-open connections
- NAT translations
- Packets dropped [packet/sec]
- Firewall drops [packet/sec]

##### NAT metrics

- Active NAT translations
- NAT translation misses [/sec]

##### VPN metrics

- IPsec tunnels active
- IKE phase-1 tunnels active
- VPN sessions (AnyConnect / Remote Access)
- SSL users
- IPsec RX/TX throughput [Mbit/sec]
- IKE RX/TX throughput [Mbit/sec]

##### HA metrics (collected if available)

- HA role status (Active / Standby)

##### BGP metrics (collected if available)

- BGP peer status (up/down) per peer
- BGP updates in/out [/sec]
- BGP session established time [sec]

##### QoS metrics (collected if available)

- Per class-map traffic in/out [bytes/sec]
- Per class-map drops [bytes/sec]

##### Additional features

- Display comprehensive configuration data
- Healthcheck (HW or logical issues on ports or switches)
- Historical reporting
- Alerting: performance metrics
- Alerting: HW issues

## Summary

|  |
| --- |
| [LAN switch monitoring : summary](https://xormon.com/pics/LAN-monitoring/LAN-switch-monitoring-summary.jpg) |

##### Supported network devices (via SNMP)

- Cisco
- Cisco-compatible SNMP MIBs
- HPE Aruba
- Huawei

##### Monitored metrics

- Data throughput [MB/sec, Mbit/sec]
- Unicast packets throughput [packet/sec]
- CPU, Memory usage
- Error packets [packet/sec]

##### Supported technology

- Port-Channel
- VLAN
- FEX
- VSS
- Physical ports

##### Additional features

- [LAN Topology](https://xormon.com/LAN-Topology.php)
- Display comprehensive configuration data
- Healthcheck (HW or logical issues on ports or switches)
- Historical reporting
- Alerting: performance metrics
- Alerting: HW issues

##### Examples

**Total: data in in bit/sec**

|  |
| --- |
| [LAN switch monitoring : data in](https://xormon.com/pics/LAN-monitoring/LAN-switch-monitoring-total-data-in-bits.jpg) |

**Total: CPU usage**

|  |
| --- |
| [LAN switch monitoring : CPU usage](https://xormon.com/pics/LAN-monitoring/LAN-switch-monitoring-CPU-usage.jpg) |

**Total: heatmap**

|  |
| --- |
| [LAN switch monitoring : heatmap](https://xormon.com/pics/LAN-monitoring/LAN-switch-monitoring-heatmap.jpg) |

**Switch: health status**

|  |
| --- |
| [LAN switch monitoring : health status](https://xormon.com/pics/LAN-monitoring/LAN-switch-monitoring-health-status.jpg) |

## Fortinet FortiGate

|  |
| --- |
| [FortiNet FortiGate monitoring : summary](https://xormon.com/pics/LAN-monitoring/FortiNet-FortiGate-monitoring/Fortinet-FortiGate-monitoring-summary.jpg) |

FortiGate and all its managed switches are monitored via FortiGate REST API.

##### Monitored devices

- FortiGate
- FortiSwitch

##### Monitored components FortiGate

- Port
- VLAN
- Port Channel
- VDOM
- VPN Tunel
- SD-WAN
- Link
- HA
- FortiAP
- CPU
- Sensors

##### Monitored components FortiSwitch

- Port

##### Monitored metrics

- Data Mbit/sec
- Packet, error
- CPU
- Memory
- Sessions
- Setup Rate
- SSL VPN (Connections, Tunels, Users)
- Latency
- Jitter
- Packet lost
- Radio data
- Temperature
- Fan
- Voltage

##### Examples

**FortiGate Data:**

|  |
| --- |
| [FortiNet FortiGate monitoring](https://xormon.com/pics/LAN-monitoring/FortiNet-FortiGate-monitoring/Fortinet-FortiGate-monitoring-Data.jpg) |

**FortiSwitch summary:**

|  |
| --- |
| [FortiNet FortiGate monitoring](https://xormon.com/pics/LAN-monitoring/FortiNet-FortiGate-monitoring/Fortinet-FortiGate-monitoring-switch-summary.jpg) |

**FortiSwitch port:**

|  |
| --- |
| [FortiNet FortiGate monitoring](https://xormon.com/pics/LAN-monitoring/FortiNet-FortiGate-monitoring/Fortinet-FortiGate-monitoring-switch-port.jpg) |

**FortiSwitch Health Status:**

|  |
| --- |
| [FortiNet FortiGate monitoring](https://xormon.com/pics/LAN-monitoring/FortiNet-FortiGate-monitoring/Fortinet-FortiGate-monitoring-switch-health-status.jpg) |
