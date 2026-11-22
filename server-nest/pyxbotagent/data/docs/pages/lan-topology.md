---
title: LAN Topology
source: https://xormon.com/LAN-Topology.php
fetched: 2026-10-31
category: LAN
---

# LAN Topology

Tabs on this page: Topology, LLDP, CDP.

## LLDP

[LAN Topology](https://xormon.com/LAN-Topology.php) features relies on LLDP data provided by switches.

You can check it right on the switch if hyou have enabled LLDP:

```
core-sw1# show lldp
  % LLDP is not enabled

# you can enable it like this
core-sw1# configure terminal
 Enter configuration commands, one per line.  End with CNTL/Z.
core-sw1(config)#lldp run

# check LLDP again
core-sw1# show lldp
 Global LLDP Information:
    Status: ACTIVE
    LLDP advertisements are sent every 30 seconds
    LLDP hold time advertised is 120 seconds
    LLDP interface reinitialisation delay is 2 seconds
```

Or test LLDP values via SNMP from any host:

```
snmpwalk -v2c -c public <YOUR_DEVICE> 1.0.8802.1.1.2
```

Change community string from public to suit your needs. Does it display LLDP data?

## CDP

CDP extends the topology already gathered via [LLDP](https://xormon.com/LAN-Topology.php#LLDP) with additional Cisco-specific details not available in the standard LLDP MIB.

Switch setup:
Check CDP status (Verify directly on the switch)

```
Switch# show cdp
Switch# show cdp neighbors
```

CLI check via snmp commands

```
snmpget -v2c -c   1.3.6.1.4.1.9.9.23.1.3.1.0
```

Result:

- INTEGER: 1 → CDP is enabled
- INTEGER: 2 → CDP is disabled

Enable globally (entire switch)

```
Switch# configure terminal
Switch(config)# cdp run
```

## Topology

XorMon preseting LAN Topology of interconnected switches (via LLDP & CDP) and attached devices to all switches (via MAC).

It works in 2 modes (both on L2):

1. Switch - Switch: using [LLDP](https://xormon.com/LAN-Topology.php#LLDP) and [CDP](https://xormon.com/LAN-Topology.php#CDP) protocols.
2. Switch - Host:
   - Using MAC adresses
   - Using MAC adresses via Cisco ACI (it will come in near future)

#### Video

[Video: XorMon Topology](https://www.youtube.com/watch?v=D9xSm8TriLY)

#### Examples

**LLDP/CDP**:

|  |
| --- |
| [LAN Topology  monitoring](https://xormon.com/pics/LAN-monitoring/LAN-Topology-1-all.jpg) |

**LLDP/CDP table**:

|  |
| --- |
| [LAN Topology  monitoring - table](https://xormon.com/pics/LAN-monitoring/LAN-Topology.jpg) |

**MAC**:

|  |
| --- |
| [LAN Topology  monitoring - MAC](https://xormon.com/pics/LAN-monitoring/LAN-Topology-monitoring-1.jpg) |
