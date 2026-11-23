---
title: IBM Power SAN Topology
source: https://xormon.com/IBM-Power-SAN-Topology.php
fetched: 2026-11-03
category: Servers / Virtualization
---

# IBM Power SAN Topology

Topology

Tool provides a graphical representation of the SAN, LAN and LVM configuration:

You can find Topology at:

- UI → Server → IBM Power Systems → Topology (SAN, LAN)
- UI → Server → IBM Power Systems → <server> → LPAR → Item → <LPAR name> → Topology (SAN, LAN, LVM)

Topology provides different types of views:

- Overview: high level view of parent components
- All connections: detailed view of all items
- Custom: limited veiw for selected components

Interactive map:

- Drag to move the topology map
- Scroll to zoom in/out
- Click on a parent component to highlight all connections originating from that component
- Click on a specific port to highlight the path to the destination port
- Hover over a connection to view utilization and WWN information
- The color of individual connections indicate utilization

Link to the global [Topology](https://xormon.com/Topology.php) page.

#### Video

[Video: XorMon Topology](https://www.youtube.com/watch?v=D9xSm8TriLY)

#### Examples

Server LAN:

|  |
| --- |
| [IBM Topology monitoring example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-LAN.jpg) |

Server SAN (NPIV):

|  |
| --- |
| [IBM Topology monitoring example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-SAN.jpg) |

LPAR LVM:

|  |
| --- |
| [IBM Topology monitoring example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-LPAR-LVM.jpg) |

LPAR LAN:

|  |
| --- |
| [IBM Topology monitoring example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-LPAR-LAN.jpg) |

LPAR SAN (SRIOV):

|  |
| --- |
| [IBM Topology monitoring SRIOV example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-LPAR-SRIOV.jpg) |

LPAR SAN (NPIV):

|  |
| --- |
| [IBM Topology monitoring NPIV example](https://xormon.com/pics/IBM-Power-Systems-monitoring/IBM-Power-Systems-topology-LPAR-SAN.jpg) |
