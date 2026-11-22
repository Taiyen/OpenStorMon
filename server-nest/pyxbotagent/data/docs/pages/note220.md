---
title: Release notes 2.2.0
source: https://xormon.com/note220.php
fetched: 2026-10-27
category: Features
---

## 2.2.30

Fixes:

- Kubernetes / OpenShift: added daemon set support
- Pure Storage FlashArray: added support for API token login authentication
- Solaris: memory graphs had switched color between used/free, fixed
- Hitachi HCP: volume health status fix
- PostgreSQL: cluster fix
- Dell EMC PowerMAX: fixed capacity graphs
- Netapp: data collection has stopped under some circumstances, fixed
- NetApp: ethernet port stats were missing, fixed
- Xen server: Fixed foreign key constraint violations in architecture save by ensuring volume parents only reference VMs and storage repositories that are actually emitted in the payload.
- VMware: only one IP was presented for each VM, now all IPs are there (from vCenter data)
- Custom Groups: fix for SSO users
- CFG Tracker: properties filter fixed
- Back-end: PM2 spawning processes main.js under some circumstances, fixed
- SQL Server: adds nolock intent for transactions
- IBM Storage Protect (TSM): alerting of errored admin schedules
- MongoDB: fixes connection to replicas
- SAN Brocade (REST API): add peer zones
- OS agent Linux:
  - Open ZFS: optimized for environments with many pools
  - 100% swap usage was presented when there was no swap defined at all, fixed

## 2.2.10

Fixes:

- IBM FlashSystem: v2.2.0 has a bug that prevents the storage connection test from running successfully, data is being collected.
- Hitachi VSP: Fixed incorrect status evaluation for mirroring, which could trigger false alerts.
- Red Hat OpenShift/Kubernetes: The cluster is missing in the alerting
- NetApp FAS/AFF: Latency has not been working since v2.2.0
- HPE OneView: supported are only Local domain users. Other domains will be configurable in a future releases.
- HPE iLO, Dell iDRAC and Lenovo XClarity: WWN extraction sometimes failing what breaks data load
- Brocade SAN: The wrong metric was used for enc\_out (encoding-disparity-errors was used instead of encoding-errors-outside-frame).
- Cisco LAN: SFP fix
- Grafana: Capacity tables imported from XorMon were not working.
- Docker: The prediction analyzer module has not been working since the v2.2.0.
- Dell EMC² XtremIO: Total data throughput per cluster has been fixed (wrong values, kB/sec vrs MB/sec)

## 2.2.0

#### Support for new technologies

- [IBM TS3k](https://xormon.com/Tape-Library-monitoring.php#IBMTS2k)
- [XenServer / Citrix / XCP-ng](https://xormon.com/server/monitoring/XenServer/XenServer-Citrix-performance-monitoring.php)
- [HPE OneView](https://xormon.com/Server-service-procesor-monitoring.php#HPEOneView)

Note: **Node.js v24** is required for this XorMon version, upgrade to it before XorMon v2.2.0 upgrade as per [this docu](https://xormon.com/upgrade-nodejs-v24.php).

#### Feature enhancements

- **Server**
  - IBM Power Systems:
    - Fixed LPAR CPU usage in % for capped LPARs
    - LAN [Topology](https://xormon.com/IBM-Power-SAN-Topology.php) has been enhanced
    - OS agent works now even without attached HMC, before OS agent data required attached HMC
  - VMware:
    - [Topology](https://xormon.com/VMware-Topology.php) new view: VMware ESXi ➡ Switch
    - Topology: new view datastore ➡ volume
  - Proxmox
    - [Topology](https://xormon.com/Proxmox-Topology.php) enhanced
    - Added [Pressure](https://xormon.com/Linux-pressure.php) CPU, IO and Memory for VM/hosts
  - oVirt, OLVM, RHV: LAN usage summary added to host and cluster totals
  - Service processor: added into [SAN Topology](https://xormon.com/Server-service-processor-Topology.php)
  - [Advisor](https://xormon.com/Resource-Configuration-Advisor.php): added Total CPU and memory savings to each page
- **OS Agent**
  - Linux: added [Pressure](https://xormon.com/Linux-pressure.php) CPU, IO and Memory
  - AIX: NVME over FC support
  - AIX: FC and Ethernet statistic support for VIO Server 4.1.1.10+
  - Solaris: runtime optimization for environments with many disks and zones on a host
  - Linux on Power: fixed a bug where the number of configured CPUs was reported incorrectly
- **Storage**
  - [Topology](https://xormon.com/SAN_Topology-storage.php): Storage ➡ Server VM
  - Netapp FAS / AFF:
    - Storage VMs added (both performance and capacity)
    - Improved health status monitoring
    - Volume snapshots added
    - Volume inode usage percentage added
    - Qtrees added (performance and quotas)
  - Pure Storage FlashArray:
    - Added Pool metric total reduction
    - Added replication in/out and lag metrics for Pods
    - Added support for asynchronous POD replication ([mirroring](https://xormon.com/copyservices-monitoring.php))
    - Added filesystem physical & logical capacity
  - Hitachi VSP:
    - Added configuration tables for Journal, Local Mirror, Remote Path Group, and Quorum Disks with status monitoring and alerting
    - Added support for copy services ([mirroring](https://xormon.com/copyservices-monitoring.php))
    - Added Pool metric data reduction
  - HPE MSA, Dell EMC² ME4/5: added health check optimization: now checking both nodes and adding the system table per node to health status
  - Infinidat InfiniBox: added to SAN Topology
- **Container (Kubernetes, Red Hat OpenShift)**
  - Menu changes
  - Monitoring stateful sets, deployments, replica sets, cron jobs and jobs
  - Health status added
  - Event log added
  - Alert can be set for number of events in the event logs
- **Network**
  - [SAN Topology](https://xormon.com/SAN_Topology.php): new view: Server ➡ Switch
  - [SAN Topology](https://xormon.com/SAN_Topology.php): SAN all (Server ➡ SAN ➡ Storage/Tape)
  - [Ping](https://xormon.com/ping-test.php) alerting: enhanced even for SAN and LAN switches
  - SAN Brocade (REST API):
    - Fix the speed values for ports and fix Data In/Out [%] graphs
    - Add the REST API port to the device configuration form
    - Add the switch IP to the device configuration form (in case a hostname is used for data collection or the switch is behind a NAT)
    - Add new [configuration table](https://xormon.com/SAN-Host-HBA-details.php) for Fabric Device Management Interface (FDMI) and for HBAs
  - SAN Cisco: fix the portChannel ports that were missing in the XorMon UI
  - SAN / LAN:
    - TOP is implemented
    - Some switches might not work properly via SNMP properly since v2.1.0, fixed
    - Add the serial number to the summary view
  - SAN: HW alert when any port goes from online to any else status (user settings)
  - LAN Cisco: add the SFP module model to the configuration table for physical ports
- **Tape**
  - IBM TS4k: added support for media 3592
  - IBM TS4300: implemented Bearer token caching to prevent memory leak caused by frequent authentication
- **Product**
  - REST API: added all CMDB configuration tables, [example](https://xormon.com/public-api-example4.php)
  - Self monitoring: the internal DB data size usage graph is now available for each hardware class
  - [Search](https://xormon.com/search-application.php): enhanced, all switch port client WWN's and server WWN's are now included
  - XorMon host CPU issues fixed, high CPU load could appear in older versions under certain circumstances
  - Aggregated graphs: the legend of all graphs contains a "Total AVG/MAX" header row
  - [Zabbix](https://xormon.com/alerting.php#zabbix) alerting integration
  - Fixed several security issues reported by third-party security penetration testing
Check the XorMon [roadmap](https://xormon.com/roadmap.php) to see what else is coming soon
