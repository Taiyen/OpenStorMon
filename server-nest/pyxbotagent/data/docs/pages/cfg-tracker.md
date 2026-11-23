---
title: Change Tracker
source: https://xormon.com/CFG-Tracker.php
fetched: 2026-10-31
category: Features
---

# Change Tracker

Change Tracker monitors configuration changes of virtual machines, storage pools and volumes.
Changes are logged approximately every hour when the application saves a snapshot of the architecture.
The list of changes is displayed in relevant places in the user interface:

- Global overview of all changes in Settings → Change Tracker
- On each Configuration page for each technology
- On the Configuration page of individual VM

Supported technologies: all Server Virtualizations, Containers, Clouds, SAN/LAN switches and storage devices

You can even use [enhanced filtering](https://xormon.com/CFG-Tracker-filters.php) in the tables.

#### Examples

**Global table**:

|  |
| --- |
| [Change Tracker monitoring](https://xormon.com/pics/CFG-Tracker-global.jpg) |

**IBM Power changes**:

|  |
| --- |
| [Change Tracker monitoring](https://xormon.com/pics/CFG-Tracker-IBM-Power-Systems.jpg) |

**VMware changes**:

|  |
| --- |
| [Change Tracker monitoring](https://xormon.com/pics/CFG-Tracker-VMware.jpg) |

VMware VM changes:

|  |
| --- |
| [Change Tracker monitoring](https://xormon.com/pics/CFG-Tracker-VMware-VM.jpg) |

#### List of watched cfg metrics

Tabs on this page: Server, Server SP, Storage, SAN, LAN, Database, Container, Cloud, Backup, Tape.

## Server

[Huawei FusionCompute](https://xormon.com/CFG-Tracker.php#fusioncompute)
[HPE Morpheus VME](https://xormon.com/CFG-Tracker.php#morpheus)
[IBM Power Systems](https://xormon.com/CFG-Tracker.php#power)
[Nutanix](https://xormon.com/CFG-Tracker.php#nutanix)
[Oracle VM](https://xormon.com/CFG-Tracker.php#oraclevm)
[Linux & AIX agent](https://xormon.com/CFG-Tracker.php#linux)
[OS Agent (IBM i)](https://xormon.com/CFG-Tracker.php#as400)
[oVirt / RHV](https://xormon.com/CFG-Tracker.php#ovirt)
[Proxmox](https://xormon.com/CFG-Tracker.php#proxmox)
[Solaris](https://xormon.com/CFG-Tracker.php#solaris)
[VMware](https://xormon.com/CFG-Tracker.php#vmware)
[Windows server
Windows Hyper-V](https://xormon.com/CFG-Tracker.php#windows)
[XenServer
XCP-ng](https://xormon.com/CFG-Tracker.php#xenserver)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | DRS Enabled |
| HA Enabled |
| **Datastore** | Physical Size |
| **Host** | CPU |
| CPU Model |
| CPU Vendor |
| GPU Capacity |
| IP Address |
| Maintenance Mode |
| Memory |
| Status |
| Version |
| **Network** | MTU |
| Port Groups |
| **VM** | IP Address |
| MAC Address |
| Memory |
| OS |
| Status |
| vCPU |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Appliance** | Build Version |
| **Cloud** | Enabled |
| Status |
| **Cluster** | Hosts |
| Status |
| **Datastore** | Active |
| Allow Provisioning |
| Allow Read |
| Allow Write |
| Default Store |
| DRS Enabled |
| Name |
| Online |
| Status |
| Storage Size |
| **Host** | Agent Version |
| CPU Cores |
| IP Address |
| Maintenance Mode |
| Memory |
| Platform Version |
| Power State |
| Status |
| Storage |
| **Instance** | Memory |
| Status |
| vCPU |
| **Network** | Active |
| DHCP |
| DHCP IP |
| Fabric ID |
| IP Address |
| IPv4 CIDR |
| IPv4 Enabled |
| IPv4 Gateway |
| IPv6 CIDR |
| IPv6 DHCP |
| IPv6 Enabled |
| IPv6 Gateway |
| IPv6 Netmask |
| Netmask |
| Primary IPv4 DNS |
| Primary IPv6 DNS |
| Public IP Address |
| Secondary IPv4 DNS |
| Secondary IPv6 DNS |
| Status |
| Subnet |
| Switch ID |
| Type |
| VLAN ID |
| **Resource Pool** | Active |
| Status |
| **VM** | Agent Version |
| Cluster |
| Display Name |
| Host |
| Hostname |
| IP Address |
| MAC Address |
| Memory |
| Name |
| OS Type |
| Owner |
| Platform |
| Platform Version |
| Power State |
| Status |
| Storage |
| Tools Status |
| Type |
| vCPU |
| **Volume** | Active |
| Configurable IOPS |
| Datastore |
| Display Name |
| Max Storage |
| Mount Path |
| Name |
| Online |
| Read-Only |
| Root Volume |
| Status |
| Volume Name |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **LPAR** | Allocated Virt |
| CPU Entitled |
| CPU Run |
| Current Mem |
| Desired |
| Desired Virt |
| Max Mem |
| Min Mem |
| Mode |
| Mode |
| Processors |
| Resource Group |
| RMC State |
| Shared CPU Pool |
| State |
| Weight |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **VM** | IP Address |
| Memory |
| vCPU |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Server** | Bios version |
| **VM** | CPU count |
| Domain type |
| Memory |
| Operating system |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Server** | Core(s) per socket |
| CPU(s) |
| Current Memory |
| Disk space |
| Hostname |
| IP Address |
| OS |
| Sockets |
| Thread(s) per core |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Server** | version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Disk** | Format |
| Size |
| **Host** | Kernel version |
| KVM version |
| Memory |
| Min LUN paths |
| OS |
| Swap |
| **Storage domain** | Size |
| Storage type |
| **VM** | CPU per socket |
| IP address |
| Memory |
| Number of sockets |
| OS |
| Power State |
| Status |
| Template |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **VM** | CPUs |
| Disk size |
| Memory |
| Status |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **CDOM** | Version |
| **LDOM** | Version |
| **OS Agent** | Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | MD Capacity |
| MD Capacity Reserved |
| MD Capacity Reserved |
| MD Capacity Used |
| MD Capacity Used |
| SSD Capacity |
| SSD Capacity Reserved |
| SSD Capacity Reserved |
| SSD Capacity Used |
| SSD Capacity Used |
| **ESXi** | Memory total |
| Version |
| **Resource pool** | CPU Limit |
| CPU Reservation |
| CPU Shares |
| CPU Shares Value |
| Memory Allocation Type |
| Memory Limit |
| Memory Reservation |
| Memory Shares |
| Memory Shares Value |
| **vCenter** | Memory total |
| Version |
| **VM** | ESXi |
| Limit |
| Memory |
| OS |
| Power State |
| Reserved |
| Shares |
| Shares value |
| Tools Status |
| vCPU |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Server** | Processor status |
| Version |
| **VM** | Memory |
| version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Host** | CPU |
| CPU Model |
| Memory |
| Socket |
| XenServer Version |
| **Storage** | Physical Size |
| Physical Usage |
| Virtual Allocation |
| **VM** | Memory |
| OS |
| Power State |
| Power State |
| vCPU |
| vCPU at startup |
| vCPU max |
| **Volume** | Physical Usage |
| Virtual Size |

## Server SP

[Cisco UCS Manager](https://xormon.com/CFG-Tracker.php#cucsmanager)
[Dell iDrac](https://xormon.com/CFG-Tracker.php#didrac)
[Dell OpenManage](https://xormon.com/CFG-Tracker.php#dellome)
[HPE iLO](https://xormon.com/CFG-Tracker.php#hpeilo)
[HPE OneView](https://xormon.com/CFG-Tracker.php#hpeoneview)
[Lenovo XClarity](https://xormon.com/CFG-Tracker.php#lxclarity)
[Supermicro BMC](https://xormon.com/CFG-Tracker.php#supermicro)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Blade** | Adaptors |
| Available Memory |
| Cores |
| CPUs |
| Enabled Cores |
| Ethernet Interfaces |
| Fibre Channel Interfaces |
| Scaled Mode |
| Slot |
| Total Memory |
| **Device** | IP Address |
| IPv6 Address |
| **Switch** | Revision |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Firmware |
| IP Address |
| **Manager** | Firmware |
| IP Address |
| **System** | BIOS Version |
| Host Name |
| Total System Memory |

## Storage

[HPE:
 Primera
 3PAR
 Alletra 9000 / MP](https://xormon.com/CFG-Tracker.php#3par)
[Ceph](https://xormon.com/CFG-Tracker.php#ceph)
[Cloudian HyperStore](https://xormon.com/CFG-Tracker.php#cloudian)
[Cohesity](https://xormon.com/CFG-Tracker.php#cohesity)
[Datacore](https://xormon.com/CFG-Tracker.php#datacore)
[DDN IntelliFlash](https://xormon.com/CFG-Tracker.php#ddnintelliflash)
[Dell SC series (Compellent)](https://xormon.com/CFG-Tracker.php#compellent)
[NetApp E/EF series](https://xormon.com/CFG-Tracker.php#eseries)
[Dell EMC:
 PowerProtect
 Data Domain](https://xormon.com/CFG-Tracker.php#datadomain)
[Dell EMC PowerFlex](https://xormon.com/CFG-Tracker.php#powerflex)
[Dell EMC PowerStore](https://xormon.com/CFG-Tracker.php#powerstore)
[Dell EMC:
 Unity
 VNXe](https://xormon.com/CFG-Tracker.php#unity)
[Dell EMC:
 PowerMax
 VMAX](https://xormon.com/CFG-Tracker.php#vmax)
[Dell EMC VPLEX](https://xormon.com/CFG-Tracker.php#vplex)
[Dell EMC XtremIO](https://xormon.com/CFG-Tracker.php#xtremio)
[ExaGrid Backup](https://xormon.com/CFG-Tracker.php#exagrid)
[Fujitsu Eternus](https://xormon.com/CFG-Tracker.php#eternus)
[Hitachi HCP](https://xormon.com/CFG-Tracker.php#hcp)
[Hitachi HNAS](https://xormon.com/CFG-Tracker.php#hnas)
[Hitachi:
 VSP G/F/E/H
 VSP 5000
 VSP One Block
 VSP](https://xormon.com/CFG-Tracker.php#vspg)
[HPE MSA](https://xormon.com/CFG-Tracker.php#dothill)
[HPE:
 Nimble
 Alletra 6000](https://xormon.com/CFG-Tracker.php#nimble)
[HPE StoreOnce](https://xormon.com/CFG-Tracker.php#storeonce)
[Huawei OceanStor](https://xormon.com/CFG-Tracker.php#oceanstor)
[Huawei Scale-Out NAS](https://xormon.com/CFG-Tracker.php#oceanstornas)
[Huawei Pacific](https://xormon.com/CFG-Tracker.php#oceanstorpacific)
[Huawei Pacific NAS](https://xormon.com/CFG-Tracker.php#oceanstorpacificnas)
[IBM Cloud Object Storage](https://xormon.com/CFG-Tracker.php#ibmcoss)
[IBM:
 DS8000
 DS6800](https://xormon.com/CFG-Tracker.php#ds8k)
[IBM:
 FlashSystem 900, 840](https://xormon.com/CFG-Tracker.php#swizflash)
[IBM:
 Storage Scale
 GPFS](https://xormon.com/CFG-Tracker.php#gpfs)
[IBM:
 XIV
 A9000](https://xormon.com/CFG-Tracker.php#xiv)
[Infinidat](https://xormon.com/CFG-Tracker.php#infinibox)
[Dell EMC:
 PowerScale
 Isilon](https://xormon.com/CFG-Tracker.php#isilon)
[Metro node](https://xormon.com/CFG-Tracker.php#metronode)
[NetApp:
 FAS C-mode
 ASA A-Series
 AFF A/C-Series](https://xormon.com/CFG-Tracker.php#netapp)
[Oracle ZFS](https://xormon.com/CFG-Tracker.php#oraclezfs)
[Everpure FlashArray](https://xormon.com/CFG-Tracker.php#pure)
[Everpure FlashBlade](https://xormon.com/CFG-Tracker.php#pureblade)
[QNAP](https://xormon.com/CFG-Tracker.php#qnap)
[Qumulo](https://xormon.com/CFG-Tracker.php#qumulo)
[Rubrik CDM](https://xormon.com/CFG-Tracker.php#rubrik)
[Scality RING](https://xormon.com/CFG-Tracker.php#scalityring)
[Dell EMC Metro node](https://xormon.com/CFG-Tracker.php#storagegrid)
[IBM:
 FlashSystem 9,7,5,3k
 SVC
 Storwize](https://xormon.com/CFG-Tracker.php#swiz)
[Synology](https://xormon.com/CFG-Tracker.php#synology)
[iXsystems:
 TrueNAS
 FreeNAS](https://xormon.com/CFG-Tracker.php#truenas)
[TrueNAS](https://xormon.com/CFG-Tracker.php#truenascale)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Total capacity |
| Version |
| **Pool** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **OSD** | Hostname |
| **RGW** | Hostname |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Drive** | Total capacity |
| **Node** | Hostname |
| IP address |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | Version |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Hostname |
| IP address |
| Version |
| **EXAScaler** | IP address |
| Version |
| **SFA** | Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Total capacity |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Pool** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **File system** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **TDEV** | Total capacity |
| **Volume** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Total capacity |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Total capacity |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Hostname |
| IP address |
| Version |
| **Pool** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| **Node** | IP address |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Quota** | Advisory Quota |
| Hard Quota |
| Soft Quota |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Node** | IP address |
| **Port** | IP address |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Pool** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Managed disk** | Total capacity |
| **Volume** | Total capacity |
| **Volume Copy** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Hostname |
| IP address |
| Version |
| **Drive** | IP address |
| Version |
| **Port** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Hostname |
| IP address |
| Version |
| **Drive** | IP address |
| Version |
| **Port** | IP address |
| Version |

## SAN

[Brocade SANnav](https://xormon.com/CFG-Tracker.php#sannav)
[Brocade SNMP](https://xormon.com/CFG-Tracker.php#sanbrcd)
[Brocade REST API](https://xormon.com/CFG-Tracker.php#sanbrcdrestapi)
[Cisco MDS, Nexus](https://xormon.com/CFG-Tracker.php#sancisco)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Available ports |
| Free ports |
| ISL ports |
| Licensed ports |
| OS Version |
| Unused ports |
| **SAN Port** | Licensed |
| Speed |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Available ports |
| Free ports |
| OS Version |
| Total ports |
| Unused ports |
| **SAN Port** | Speed |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Available ports |
| Free ports |
| Licensed ports |
| OS Version |
| Total ports |
| Unused ports |
| **SAN Port** | Speed |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Available ports |
| Free ports |
| Licensed ports |
| OS Version |
| Unused ports |
| **SAN Port** | Speed |

## LAN

[Cisco Firewall](https://xormon.com/CFG-Tracker.php#firewallcisco)
[F5 BIG-IP](https://xormon.com/CFG-Tracker.php#f5loadbalancer)
[FortiGate](https://xormon.com/CFG-Tracker.php#fortigate)
[FortiSwitch](https://xormon.com/CFG-Tracker.php#fortiswitch)
[Juniper](https://xormon.com/CFG-Tracker.php#juniper)
[Cisco](https://xormon.com/CFG-Tracker.php#lancisco)
[Others](https://xormon.com/CFG-Tracker.php#lanothers)
[Palo Alto Firewall](https://xormon.com/CFG-Tracker.php#paloalto)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP |
| OS Version |
| **HA Interface** | Admin status |
| Operational status |
| Speed |
| State |
| **Interface** | Admin status |
| Speed |
| State |
| **Port Channel** | Admin status |
| Operational status |
| Speed |
| State |
| **VLAN Interface** | Admin status |
| Description |
| Operational status |
| Speed |
| State |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **F5 BIG-IP** | HA Role |
| Hostname |
| IP |
| Total ports |
| Version |
| **Node** | Enabled State |
| Monitor Status |
| **Port** | Admin status |
| Duplex |
| MTU |
| Operational status |
| Speed |
| **Port Channel** | LACP Mode |
| Members |
| **VLAN** | MTU |
| VLAN ID |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **BGP Neighbor** | Admin Status |
| State |
| VDOM |
| **Device** | BGP |
| Central Mgmt |
| Certificates |
| HA Cluster |
| IPsec VPN |
| ISL ports |
| Link |
| Managed APs |
| Managed Switches |
| NTP synchronized |
| OS Version |
| OSPF |
| SD-WAN |
| SSL VPN |
| Total ports |
| Unused ports |
| **FortiAP** | Connection |
| OS Version |
| Radios |
| **HA** | Hostname |
| Role |
| Sync Status |
| **Interface** | Admin status |
| Duplex |
| Operational status |
| SFP Present |
| Speed |
| State |
| VDOM |
| VLAN ID |
| VLAN IDs |
| **Link** | Link |
| Status |
| VDOM |
| **OSPF Neighbor** | State |
| VDOM |
| **Port Channel** | Admin status |
| Operational status |
| Speed |
| State |
| VDOM |
| VLAN IDs |
| **SD-WAN** | Status |
| VDOM |
| **Tunnel Interface** | Admin status |
| Operational status |
| State |
| VDOM |
| **VLAN** | Admin status |
| Operational status |
| Speed |
| State |
| VDOM |
| VLAN ID |
| VLAN IDs |
| **VPN Tunnel** | Status |
| Type |
| VDOM |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **FortiSwitch** | OS Version |
| Port Count |
| State |
| **Port** | Duplex |
| Link status |
| Operational status |
| PoE Status |
| Speed |
| VLAN |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Hostname |
| IP address |
| ISL ports |
| OS Version |
| Status |
| Total ports |
| Unused ports |
| **Port** | Admin status |
| Operational status |
| Port Channel |
| Speed |
| VLAN IDs |
| VLAN names |
| **Port Channel** | Admin status |
| LACP Mode |
| Operational status |
| Speed |
| VLAN IDs |
| VLAN names |
| **VLAN** | Admin status |
| Operational status |
| VLAN ID |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | ISL ports |
| OS Version |
| Total ports |
| Unused ports |
| **LAN Port** | Speed |
| VLAN IDs |
| VLAN names |
| **Port channel** | Speed |
| VLAN IDs |
| VLAN names |
| **VLAN Port** | Speed |
| VLAN IDs |
| VLAN names |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | ISL ports |
| OS Version |
| Total ports |
| Unused ports |
| **LAN Port** | Speed |
| VLAN IDs |
| VLAN names |
| **Port channel** | Speed |
| VLAN IDs |
| VLAN names |
| **VLAN Port** | Speed |
| VLAN IDs |
| VLAN names |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Aggregate Ethernet** | Duplex |
| MTU |
| Operational status |
| Speed |
| **Device** | Active IPsec tunnels |
| Certificates |
| HA mode |
| HA state synchronization |
| Hostname |
| Interfaces |
| IPsec tunnels |
| Licenses |
| Management IP |
| Operational mode |
| PAN-OS version |
| Virtual routers |
| VSYS |
| Zones |
| **Ethernet Interface** | Admin status |
| Duplex |
| MTU |
| Operational status |
| Speed |
| **HA** | State |
| **Routing Peer** | State |
| **Tunnel Interface** | Duplex |
| MTU |
| Operational status |
| Speed |
| **VLAN Interface** | Configured link state |
| Duplex |
| MTU |
| Operational status |
| Speed |
| **VPN Tunnel** | Status |

## Database

[IBM Db2](https://xormon.com/CFG-Tracker.php#db2)
[Microsoft SQL Server](https://xormon.com/CFG-Tracker.php#sqlserver)
[Oracle DB](https://xormon.com/CFG-Tracker.php#oracledb)
[PostgreSQL](https://xormon.com/CFG-Tracker.php#postgres)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **DB Folder** | IP Address |
| Status |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | Remote access |
| Remote data archive |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **DB folder** | Archive Mode |
| Flashback Activate |
| IP Address |
| Login |
| Open Mode |
| Status |
| **Instance** | Archive Mode |
| Flashback Activate |
| IP Address |
| Login |
| Open Mode |
| Status |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | IP Address |

## Container

[Kubernetes](https://xormon.com/CFG-Tracker.php#kubernetes)
[Red Hat OpenShift](https://xormon.com/CFG-Tracker.php#openshift)
[VMware Tanzu](https://xormon.com/CFG-Tracker.php#tanzu)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Node** | Container Runtime Version |
| Kubelet version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Node** | Container Runtime Version |
| Kubelet version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Node** | Container Runtime Version |
| Kubelet version |

## Cloud

[Amazon Web Services](https://xormon.com/CFG-Tracker.php#aws)
[Google Cloud](https://xormon.com/CFG-Tracker.php#gcloud)
[Microsoft Azure](https://xormon.com/CFG-Tracker.php#azure)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Elastic Compute Cloud** | Type |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cloud Compute** | Disk Size [GB] |
| Instance Size |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Azure Storage Account** | Location |
| **Azure Virtual Machine** | Disk Size [GB] |
| Instance size |
| Location |
| Operation System |

## Backup

[Cohesity](https://xormon.com/CFG-Tracker.php#cohesity)
[Rubrik CDM](https://xormon.com/CFG-Tracker.php#rubrik)
[Veeam B&R 13](https://xormon.com/CFG-Tracker.php#veeambr)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Cluster** | Version |
| **Device** | IP address |
| Version |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | IP address |
| Version |
| **Pool** | Total capacity |

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **Device** | Total Capacity (GB) |
| **Object Storage Repository** | Capacity (GB) |
| **Repository** | Capacity (GB) |

## Tape

[Cybernetics Virtual Tape Library](https://xormon.com/CFG-Tracker.php#cyberneticsvtl)

##### Configurations

| Subsystem | Name |  |
| --- | --- | --- |
| **CYRAID Array** | Array State |
| RAID Level |
| Status |
| **Device** | Compression Algorithm |
| Firmware Version |
| FQDN |
| Library Name |
| Lockdown Enabled |
| Lockdown Mode |
| Physical Tape Drives |
| Physical Tape Libraries |
| Physical Tapes |
| Status |
| Total Cartridges |
| Total Drives |
| Total Slots |
| **Disk** | Status |
| **Drive** | Emulation |
| Logical Library |
| **Logical Library** | ID |
| Import/Export Slots |
| Name |
| Normal Slots |
| Physical Tapes |
| Total Drives |
| Total Slots |
| Total Tapes |
| **Physical Tape Drive** | Firmware Version |
| Health |
| **Physical Tape Library** | Firmware Version |
| Health |
| Mode |
| Normal Slots |
| Physical Tape Drives |
| Physical Tapes |
| Total Slots |
| **Pool** | Pool Name |
