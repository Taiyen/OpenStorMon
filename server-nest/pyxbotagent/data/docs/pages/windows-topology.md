---
title: Windows Topology
source: https://xormon.com/Windows-Topology.php
fetched: 2026-11-05
category: Topology
---

# Windows Topology

The Topology tool provides a graphical representation of logical connections between tape libraries and the SAN and internal drive architecture

You can find Topology at:

- UI → Server → Windows → <tape name> → Topology

It provides 2 topology levels:

- Drives to Storage Volumes
- Windows FC ports to SAN switch ports

Supported protocols:

- Fibre Channel
- iSCSI

Topology provides different types of views:

- Overview: high level view of parent components
- All connections: detailed view of all connections
- Custom: limited veiw for selected components

Interactive map:

- Drag to move the topology map
- Scroll to zoom in/out
- Click on a parent component to highlight all connections originating from that component
- Click on a specific VM to highlight the path

Link to the global [Topology](https://xormon.com/Topology.php) page.

#### Video

[Video: XorMon Topology](https://www.youtube.com/watch?v=D9xSm8TriLY)

#### Examples

**Windows server to Storage**:

|  |
| --- |
| [Windows Topology](https://xormon.com/pics/Windows-Topology-diagram-01.jpg) |

**Windows Hyper-V VM to Storage**:

|  |
| --- |
| [Windows Hyper-V Topology](https://xormon.com/pics/Microsoft-Windows-Hyper-V-Topology-example1.png) |
