---
title: Custom Group
source: https://xormon.com/custom_groups.php
fetched: 2026-10-31
category: Features
---

# Custom Group

**Custom Group** is a collection of objects sharing a common use, location, project, etc.
Performance metrics for objects in the Custom group can be then viewed in one place.

Custom groups can be [shared between users](https://xormon.com/custom_groups-sharing.php)

Only objects of the same type (class, hardware type and subsystem) can be assigned to a Custom group.
For example:

- IBM Power, LPARs
- VMware VMs
- Storage Volumes
- SAN/LAN switch ports
- ... and many others

There is one exception. Virtual machines from various virtualization platforms, can be combined in a single Custom group.
Only common subset of performance metrics is shown in this case: CPU usage in Cores and %.

Custom Group can be used in other tools throughout XorMon.
You can create an Alerts, Reports or Exports for any Custom group.

Custom Group can be organized into **folders** for easier acces.
Heatmaps are part of the custom groups as well.

#### Creating Custom Group

- UI ➡ Settings ➡ Custom group
- Select Class in the top menu (Server, Storage, SAN...)
- Add Custom group
- Assign name
- Select Type and/or Subsystem
- Select folder (Create a new one if needed)
- Select items
  Item selection supports:
  - Filtering by parent objects
  - Direct selection
  - Regular expressions
  - Selection by tags
  - Multiple rules for fine-grained selection
- Save the Custom group

|  |
| --- |
| [Custom group monitoring](https://xormon.com/pics/custom-group-cfg.jpg) |

Newly created Custom Group are immediately displayed in the top navigation menu.

#### Subsystems available in Custom Group

Tabs on this page: Server, Storage, SAN, Database, Container, Cloud.

## Server

- IBM Power Systems
  - LPAR
  - Server
  - Shared CPU Pool
- VMware
  - Cluster
  - Datastore
  - ESXi
  - VM
- Nutanix
  - Host
  - Storage pool
  - Storag Container
  - VM
- Proxmox
  - Node
  - Storage
  - VM
- Oracle VM
  - Server
  - VM
- Linux
  - Server
- Windows / Hyper-V
  - Cluster
  - Server
  - VM
- Cross Platform (all server VMs)
  - VM

**Example: IBM Power Systems LPARs**

|  |
| --- |
| [Custom group IBM Power monitoring](https://xormon.com/pics/custom-group-power.jpg) |

**Example: VMware VMs**

|  |
| --- |
| [Custom group VMware monitoring](https://xormon.com/pics/custom-group-vmware.jpg) |

## Storage

- Storage total
- Pool
- Node
- Host
- Volume

**Example: Storage Pools**

|  |
| --- |
| [Storage monitoring](https://xormon.com/pics/custom-group-storage.jpg) |

## SAN

- Switch total
- Port

**Example: SAN ports**

|  |
| --- |
| [SAN monitoring](https://xormon.com/pics/custom-group-SAN.jpg) |

## Database

- IBM Db2
  - Buffer Pool
  - Member
- Oracle DB
  - Instance
- PostgreSQL
  - Cluster
  - Instance
- MS SQL Server
  - Cluster
  - Instance

## Container

- Docker
  - Container
  - Volume
- Kubernetes
  - Container
  - Namespace
  - Node
  - Pod
- RedHat OpenShift
  - Container
  - Namespace
  - Node
  - Pod

## Cloud

- AWS
- MS Azure
- Google Cloud
  - Cloud Compute
  - Cloud Database

## Custom Group usage

[Video: Custom Group usage](https://www.youtube.com/watch?v=XjZPuxmcCRA)

## Filter items by parent device

[Video: Filter items by parent device](https://www.youtube.com/watch?v=zD8fpD_iYMU)
