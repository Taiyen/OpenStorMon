---
title: VMware Topology
source: https://xormon.com/VMware-Topology.php
fetched: 2026-11-03
category: Servers / Virtualization
---

# VMware Topology

The Topology tool provides a graphical representation of logical connections between Virtual Machines, Datastores and Storage volumes.

You can find Topology at:

- UI → Server → VMware → Topology
- UI → Server → VMware → vCenter → Topology
- UI → Server → VMware → vCenter → Datastores → Individual Datastore → Tab: Topology
- UI → Server → VMware → vCenter → Cluster → VM → Individual VM → Tab: Topology

Topology provides different types of views:

- Overview: high level view of parent components
- All connections: detailed view of all VM connections
- Custom: limited veiw for selected components

Interactive map:

- Drag to move the topology map
- Scroll to zoom in/out
- Click on a parent component to highlight all connections originating from that component
- Click on a specific VM to highlight the path to Datastore and Storage volume

Link to the global [Topology](https://xormon.com/Topology.php) page.

#### Video

[Video: XorMon Topology](https://www.youtube.com/watch?v=D9xSm8TriLY)

#### Examples

VM → Datastore → Storage Volume: all

|  |
| --- |
| [VMware Topology](https://xormon.com/pics/VMware-monitoring/VMware-Topology-VM-storage-all.jpg) |

VM → Datastore → Storage Volume:

|  |
| --- |
| [VMware Topology all](https://xormon.com/pics/VMware-monitoring/VMware-Topology-VM-storage.jpg) |

ESXi → SAN switch port:

|  |
| --- |
| [VMware Topology ESXi](https://xormon.com/pics/VMware-monitoring/VMware-Topology-ESXi.jpg) |
