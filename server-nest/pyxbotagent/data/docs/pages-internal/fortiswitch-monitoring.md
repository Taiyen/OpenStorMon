---
title: FortiSwitch Monitoring
source: internal — written from the application source (no page on xormon.com)
written: 2026-07-27
category: LAN
watch:
  - fortiswitch
  - fortinet
---

# FortiSwitch Monitoring

XorMon monitors **Fortinet FortiSwitch** access switches that are managed by a FortiGate
firewall ("FortiLink" mode). FortiSwitches are **discovered automatically** through the
FortiGate switch-controller API — you do **not** add them as separate devices.

## How FortiSwitches get into XorMon

1. Add the **FortiGate** device as described in *LAN monitoring installation* (FortiOS
   REST API v2, API token, FortiOS 7.0+). No SNMP is required.
2. During each collection XorMon queries the FortiGate switch controller and registers every
   managed FortiSwitch as its **own LAN device** in the left menu, next to the FortiGates.
3. Ports of the switch are registered as child items (subsystem *Port*).

If no FortiSwitch appears, check that the FortiGate really manages switches
(*WiFi & Switch Controller ▸ Managed FortiSwitches* in FortiOS) and that the API token's
administrator profile is allowed to read the switch-controller endpoints.

## Where to find it

Left menu ▸ **LAN** ▸ the FortiSwitch device (listed as a top-level LAN device, alongside
the FortiGate that discovered it).

Per-switch pages:

| Page | Content |
| --- | --- |
| **Summary** | Overview of the switch — configuration, health status, CPU / Memory graphs and a per-port performance table |
| **Data** | Throughput (data in / out) for the switch and its ports |
| **Packet** | Unicast packets, errors and discards |
| **PoE** | Power over Ethernet consumption — **shown only when at least one port is PoE-capable** |

## Monitored metrics

**Switch (device level)** — a rollup of its ports plus switch health:

- Data in / out (bits and bytes)
- Unicast packets in / out
- Errors in / out, discards in / out
- **CPU usage**, **memory used %**, **temperature** (from the switch health endpoint)

**Port level:**

- Data in / out (bits and bytes)
- **Utilization in / out** (%)
- Unicast packets in / out
- Errors in / out, discards in / out
- **CRC errors**
- **PoE power usage** (W)

## Configuration data collected

**Switch:** VDOM, name, serial number, OS version, state, connection status, port count,
max PoE budget [W], "connecting from" (the managing FortiGate), join time, uptime and the
FortiLink interface.

**Port:** port name, switch serial, link status, VLAN, duplex, speed [Mbps], PoE capable,
PoE status, PoE power [W], operational status, plus the topology links —
ISL peer device / port / trunk, FortiGate peer device / port, FortiLink uplink flag,
MC-LAG and MC-LAG ICL.

## Topology

FortiSwitches take part in the **LAN topology**. XorMon draws:

- the **FortiLink** connection between the FortiGate interface and the switch uplink port, and
- **ISL stack links** between FortiSwitches (matched by peer serial number and port).

Opening the topology from a FortiSwitch shows the switch in the context of its parent
FortiGate. See also *LAN topology*.

## Health status

FortiSwitches report a **health status** derived from the switch state and connection status,
so a switch that drops off the FortiGate controller is visible in Health Status views.

## Notes

- FortiSwitch is monitored **only through its managing FortiGate** — a standalone
  (non-FortiLink) FortiSwitch is not supported.
- The **PoE** page is hidden for switches whose ports report no PoE capability.
- Related: *LAN performance monitoring*, *LAN topology*, *LAN SFP power*,
  *LAN monitoring installation* (FortiGate section).
