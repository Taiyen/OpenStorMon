---
title: Install XorMon
source: https://xormon.com/install-ng.php
fetched: 2026-11-11
category: Install / Getting started
---

# Install XorMon

XorMon deployment

#### Installation methods

Only Linux x86/ppc is supported as a hosting platform

- 1. [XorMon Virtual Appliance](https://xormon.com/install-appliance.php)
- 2. [Docker / Podman](https://xormon.com/install-docker.php)
- 3. [RedHat OpenShift](https://xormon.com/install-openshift.php)
- 4. [Linux](https://xormon.com/install-linux.php)
- 5. [AIX](https://xormon.com/install-aix.php)
- 6. [Microsoft Windows](https://xormon.com/install-windows.php)
- 7. [Xorux Virtual Appliance](https://xormon.com/install-appliance-xorux.php)

#### Access summary

Tabs on this page: Storage, Server, Server SP, Mainframe, Database, Cloud, Container, SAN, LAN, Backup, Tape.

## Tape

| Technology | Interface | User role | Used ports |
| --- | --- | --- | --- |
| [Cybernetics VTL](https://xormon.com/install-tape-library.php#Cybernetics) | REST API | read-only | XorMon ➡ Cybernetics:443 |
| [IBM TS 4500/4300](https://xormon.com/install-tape-library.php#IBM) | REST API | Monitor | XorMon ➡ IBM tape:443 |
| [IBM TS 2/3k](https://xormon.com/install-tape-library.php#IBMTS2k) | SNMP | read only | XorMon ➡ IBM tape:161 UDP |
| [Dell EMC² ML3](https://xormon.com/install-tape-library.php#Dell) | REST API | Monitor | XorMon ➡ Dell EMC² ML3:443 |
| [Quantum Scalar](https://xormon.com/install-tape-library.php#IBM) | REST API | User | XorMon ➡ Quantum Scalar:443 |
| [HPE ESL G3](https://xormon.com/install-tape-library.php#HPE) | REST API | User | XorMon ➡ HPE ESL G3:443 |
| [Fujitsu Storage Scalar](https://xormon.com/install-tape-library.php#Fujitsu) | REST API | User | XorMon ➡ Fujitsu Storage Scalar:443 |

## Backup

| Technology | Interface | User role | Used ports |
| --- | --- | --- | --- |
| [Cohesity DataProtect](https://xormon.com/storage/monitoring/Cohesity/Cohesity-monitoring.php) | REST API | Viewer | XorMon ➡ Cohesity:443 |
| [Commvault](https://xormon.com/install-backup.php#Commvault) | REST API | View All | XorMon ➡ Commvault:443 |
| [IBM Storage Protect (TSM)](https://xormon.com/install-backup.php#IBMSpectrumProtect) | DSMADMC | Operator | XorMon ➡ TSM server:22 |
| [Rubrik CDM](https://xormon.com/storage/monitoring/Rubrik/Rubrik-monitoring.php) | REST API | ReadOnlyAdminRole | XorMon ➡ Rubrik:443 |
| [Veeam Backup and Recovery](https://xormon.com/install-backup.php#Veeam) | Veeam ONE | Veeam ONE Read-Only Users | XorMon ➡ Veeam ONE:1239 |
| [Veritas NetBackup](https://xormon.com/install-backup.php#VeritasNetBackup) | REST API | restricted | XorMon ➡ NetBackup:1556 |

## Database

| Technology | Data source | Interface | User role | Used ports |
| --- | --- | --- | --- | --- |
| [EDB](https://xormon.com/install-database.php#PostgreSQL) | EDB | SQL | read-only | XorMon ➡ EDB:5432 |
| [IBM Db2](https://xormon.com/install-database.php#IBMDb2) | IBM Db2 | ODBC | view | XorMon ➡ Db2:25010 |
| [Microsoft SQL Server](https://xormon.com/install-database.php#MSSQLServer) | MS SQL Server | ODBC | view role | XorMon ➡ SQL Server:1433 |
| [MongoDB](https://xormon.com/install-database.php#MongoDB) | MongoDB | ODBC | dbStats, collStats | XorMon ➡ MongoDB:27017 |
| [Oracle Database](https://xormon.com/install-database.php#OracleDB) | DB instance | SQL | select\_catalog\_role | XorMon ➡ DB:1521 |
| [PostgreSQL](https://xormon.com/install-database.php#PostgreSQL) | PostgreSQL | SQL | read-only | XorMon ➡ PostgreSQL:5432 |

## Storage

[Dell EMC²](https://xormon.com/install-ng.php#s-pills-1)
[IBM](https://xormon.com/install-ng.php#s-pills-2)
[NetApp](https://xormon.com/install-ng.php#s-pills-3)
[Hitachi](https://xormon.com/install-ng.php#s-pills-4)
[HPE](https://xormon.com/install-ng.php#s-pills-5)
[Lenovo](https://xormon.com/install-ng.php#s-pills-6)
[Others](https://xormon.com/install-ng.php#s-pills-8)

| Vendor | Storage type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| Dell EMC² | [ECS](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS) | System Monitor | REST API | 4443 |  |
| [Data Domain](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#DATADOMAIN) | user | CLI | 22 |  |
| [ME4/ME5 via SMI-S](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |  |
| [ME4/ME5 via WBI](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4-WBI) | monitor | REST API | 443 |  |
| [PowerFlex](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERFLEX) | monitor role | REST API | 443 |  |
| [Metro Node](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Metronode) | read only | CLI REST API | 22, 443 |  |
| [ObjectScale](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS) | System Monitor | REST API | 4443 |  |
| [PowerMax](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX) | performance monitor | REST API | 8443 |  |
| [PowerScale / Isilon](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ISILON) | read only | REST API | 8080 |  |
| [PowerStore](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERSTORE) | operator | REST API | 443 |  |
| [Unity](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#UNITY) | operator | UEM CLI | 443 | Unisphere UEM CLI |
| [VMAX](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX) | performance monitor | REST API | 8443 |  |
| [VPLEX](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VPLEX) | vplexuser | CLI REST API | 22, 443 |  |
| [SC series (Compellent)](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Compellent) | Reporter | REST API | 3033 | Enterprise Manager or  DSM Data Collector |
| [XtremIO](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#XTREMIO) | read only | REST API | 443 |  |

| Vendor | Storage type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| IBM | [Cloud Object Storage](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#COSS) | read | API | 443 |  |
| [DS8000](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#DS8000) | monitor | DScli | 1750, 1751 | IBM DScli |
| [Storwize](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC) | [Monitor](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |  |
| [Storage Virtualize (SVC)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC) | [Monitor](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |  |
| [FlashSystem V9000,9100,V840](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000) | [Monitor](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |  |
| [FlashSystem 9XXX, 7XXX, 5XXX](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000) | [Monitor](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |  |
| [FlashSystem 900,840](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMFLASH) | [RestrictedAdmin](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |  |
| [Storage Defender Data Protect](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#StorageDefender) | Viewer | REST API | 443 |  |
| [XIV,A9000](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV) | readonly | SMI-S | 5989 |  |
| [DS3000,4000,5000](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#DS5K) | monitor | REST API | 443 |  |
| [Storage Scale (GPFS)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE) | monitor | API | 443 |  |
| [Elastic Storage Server (ESS)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE) | monitor | API | 443 |  |

| Vendor | Storage type | User role | Interface | Used ports |
| --- | --- | --- | --- | --- |
| NetApp | [C-mode: REST API](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI) | readonly | REST API | 443 |
| [E/EF-series](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#Eseries) | monitor | REST API | 8443 |
| [StorageGRID](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#StorageGRID) | monitor | REST API | 443 |

| Vendor | Storage type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| Hitachi | [HCP](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HCP) | Monitor | REST API, SNMP | TCP:443, UDP:161 |  |
| [HNAS](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HNAS) | read-only | Rest API | TCP:8444 |  |
| [VSP-G/F/E/H VSP 5000 VSP One Block VSP HUS-VM](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG) | read only | CCI/Export Tool/SNMP | TCP: 1099, 51099 - 51101 UDP: 31001 UDP: 161 | CCI Export Tool |
| [VSP-G/F/E/H VSP 5000 VSP One Block VSP HUS-VM](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG) | read only | REST API/Export Tool | TCP: 1099, 51099 - 51101 | Export Tool |

| Vendor | Storage type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| HPE | [Primera](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR) | browse | WSAPI (REST API) | 8080 |  |
| [3PAR](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR) | browse | WSAPI (REST API) | 8080 |  |
| [Alletra 9000](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR) | browse | WSAPI (REST API) | 8080 |  |
| [Alletra MP](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR) | browse | WSAPI (REST API) | 8080 |  |
| [Alletra 6000](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE) | guest | CLI | 22 |  |
| [XP7 / XP8](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#XP7) | read only | CCI, Export Tool  SNMP | TCP: 1099, 51099 - 51101 UDP: 31001 UDP: 161 | CCI Export Tool |
| [MSA: via WBI](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#MSA-WBI) | monitor | REST API | 443 |  |
| [MSA: via SMI-S](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#MSA) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |  |
| [Nimble](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE) | guest | CLI | 22 |  |
| [StoreOnce](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#STOREONCE) | user | REST API | 443 |  |

| Vendor | Storage type | User role | Interface | Used ports |
| --- | --- | --- | --- | --- |
| Lenovo | [Storage V Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#Storwize) | [Monitor](https://xormon.com/storwize-rights.php) | CLI | 22 |
| [Storage S Series: WBI](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#S2200-WBI) | monitor | REST API | 443 |
| [Storage S Series: SMI-S](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#S2200) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |
| [DS Series: WBI](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DS-WBI) | monitor | REST API | 443 |
| [ThinkSystem DS Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DS) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |
| [ThinkSystem DE Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DS) | monitor | REST API | 8443 |
| [DM Series: REST API](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DM-RESTAPI) | monitor | REST API | 443 |
| [DG Series: REST API](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DM-RESTAPI) | monitor | REST API | 443 |
| [ThinkSystem DG Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DM) | monitor | Lenovo CLI Lenovo API | 22, 80, 443 |

| Vendor | Storage type | User role | Interface | Used ports |
| --- | --- | --- | --- | --- |
| Ceph | [Ceph](https://xormon.com/storage/monitoring/Ceph/Ceph-monitoring.php) | read-only | Prometheus API | 9283 |
| Cloudian | [HyperStore](https://xormon.com/storage/monitoring/Cloudian/Cloudian-monitoring.php) | cloudian\_admin in HyperIQ | REST API via HyperIQ | 443 |
| Cohesity | [DataProtect](https://xormon.com/storage/monitoring/Cohesity/Cohesity-monitoring.php) | Viewer | REST API | 443 |
| DDN | [EXAScaler](https://xormon.com/storage/monitoring/DDN/DDN-monitoring.php) | Read only | REST API | 443 |
| Dot Hill | [AssuredSAN via WBI](https://xormon.com/storage/monitoring/DotHill/DotHill-monitoring.php#DotHill-WBI) | monitor | REST API | 443 |
| ExaGrid | [Tiered Backup Storage](https://xormon.com/storage/monitoring/ExaGrid/ExaGrid-Tiered-Backup-Storage-monitoring.php) | read-only | SNMP | 161 UDP |
| Fujitsu | [ETERNUS](https://xormon.com/storage/monitoring/Fujitsu/Fujitsu-ETERNUS-monitoring.php) | read-only | CLI | 22 (SSH) TCP |
| Huawei | [OceanStor](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor) | read-only | REST API | 8088 |
| [Dorado](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor) | read-only | REST API | 8088 |
| Infinidat | [InfiniBox](https://xormon.com/storage/monitoring/INFINIDAT/INFINIDAT-Infinibox-monitoring.php) | read\_only | REST API | 443 |
| Inspur | [Inspur](https://xormon.com/storage/monitoring/Inspur/Inspur-monitoring.php) | [Monitor](https://xormon.com/storwize-rights.php) | SVC CLI | 22 |
| iXsystems | [FreeNAS](https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php) | root | REST API | 443 |
| [TrueNAS](https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php) | root | REST API | 443 |
| Oracle | [Oracle ZFS](https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php) | read, create | REST API | 215 |
| Pure Storage | [FlashArray](https://xormon.com/storage/monitoring/PureStorage/PureStorage-monitoring.php) | read-only | REST API | 443 |
| [FlashBlade](https://xormon.com/storage/monitoring/PureStorage/PureStorage-monitoring.php#FlashBlade) | read-only | REST API | 443 |
| QNAP | [QNAP](https://xormon.com/storage/monitoring/QNAP/QNAP-monitoring.php) | regular OS user | SSH | 22 |
| Quantum | [StorNext via WBI](https://xormon.com/storage/monitoring/Quantum/Quantum-StorNext-monitoring.php#WBI) | monitor | REST API | 443 |
| [StorNext via SMI-S](https://xormon.com/storage/monitoring/Quantum/Quantum-StorNext-monitoring.php#SMIS) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |
| Qumulo | [Qumulo](https://xormon.com/storage/monitoring/Qumulo/Qumulo-monitoring.php) | Users | REST API | 443 |
| Rubrik | [CDM](https://xormon.com/storage/monitoring/Rubrik/Rubrik-monitoring.php) | ReadOnlyAdminRole | REST API | 443 |
| Scality | [RING](https://xormon.com/storage/monitoring/Scality/Scality-monitoring.php) | monitor manager | REST API | 443 |
| Seagate | [Exos X via WBI](https://xormon.com/storage/monitoring/Seagate/Seagate-monitoring.php#SeagateExosX-WBI) | monitor | REST API | 443 |
| [Exos X via SMI-S](https://xormon.com/storage/monitoring/Seagate/Seagate-monitoring.php#SeagateExosX) | monitor | REST API SMI-S | 80, 5988 (443, 5989) |
| Synology | [Synology](https://xormon.com/storage/monitoring/Synology/Synology-monitoring.php) | read | SNMP  v2c, v3 | UDP:161 |

## Container

| Technology | Data source | Interface | User role | Used ports |
| --- | --- | --- | --- | --- |
| [Docker](https://xormon.com/install-container.php#Docker) | Docker | REST API | not privileged account | Docker ➡ XorMon:8162 |
| [Kubernetes](https://xormon.com/install-container.php#Kubernetes) | Kubernetes | REST API | read-only (actions: get, view, list) | XorMon ➡ Kubernetes:443/6443 |
| [OpenShift](https://xormon.com/install-container.php#OpenShiftConsole) | OpenShift | REST API | read-only (actions: get, view, list) | XorMon ➡ Kubernetes:443/6443 |
| [VMware Tanzu](https://xormon.com/install-container.php#VMwareTanzu) | Kubernetes | REST API | read-only (actions: get, view, list) | XorMon ➡ VMware Tanzu:443/6443 |

## Cloud

| Technology | Data source | Interface | User role | Used ports |
| --- | --- | --- | --- | --- |
| [AWS](https://xormon.com/install-cloud.php#AWS) | Amazon CloudWatch | AWS CLI | read-only | XorMon ➡ AWS:443 |
| [Azure](https://xormon.com/install-cloud.php#Azure) | Azure REST API | REST API | Monitoring reader | XorMon ➡ Azure:443 |
| [Google Cloud](https://xormon.com/install-cloud.php#GoogleCloud) | Google Cloud Monitoring API | Google SDK (for token) / REST API | viewer | XorMon ➡ Cloud:443 |
| [IBM Cloud](https://xormon.com/install-cloud.php#IBMCloud) | IBM Cloud REST API | REST API | Monitoring reader | XorMon ➡ IBM Cloud:443 |
| [KCU (Skytap)](https://xormon.com/install-cloud.php#Skytap) | KCU REST API | REST API | Monitoring reader | XorMon ➡ KCU:443 |

## Server SP

| Technology | Data source | Interface | User role | Used ports |
| --- | --- | --- | --- | --- |
| [Cisco UCS](https://xormon.com/Server-service-procesor-monitoring.php#CiscoUCS) | UCS | REST API | Read Only | XorMon ➡ UCS:443 |
| [Dell iDRAC](https://xormon.com/Server-service-processor-monitoring-installation.php#DelliDRAC) | iDRAC | REST API | Read Only | XorMon ➡ iDRAC:443 |
| [Dell OpenManage](https://xormon.com/Server-service-processor-monitoring-installation.php#DellOpenManage) | OpenManage | REST API | Read Only | XorMon ➡ OpenManage:443 |
| [HPE OneView](https://xormon.com/Server-service-processor-monitoring-installation.php#HPEOneView) | OneView | REST API | read-only | XorMon ➡ OneView:443 |
| [HPE iLO](https://xormon.com/Server-service-processor-monitoring-installation.php) | iLO | REST API | read-only | XorMon ➡ iLO:443 |
| [Lenovo Xclarity](https://xormon.com/Server-service-processor-monitoring-installation.php#Xclarity) | Xclarity | REST API | read-only | XorMon ➡ Xclarity:443 |
| [Supermicro BMC](https://xormon.com/Server-service-processor-monitoring-installation.php#Supermicro) | BMC | REST API | read-only | XorMon ➡ BMC:443 |

## Mainframe

| Technology | Data source | Interface | User role | Used ports |
| --- | --- | --- | --- | --- |
| [IBM Z Mainframe](https://xormon.com/server/monitoring/IBM-Mainframe/IBM-mainframe-monitoring-installation.php) | HMC | HMC REST API | read-only | XorMon ➡ HMC:6794 |

## Server

| Technology | Data source | Interface | User role | Used ports | Note |
| --- | --- | --- | --- | --- | --- |
| [Huawei FusionCompute](https://xormon.com/Huawei-FusionCompute-monitoring-installation.php) | FusionCompute Manager | REST API | read-only | XorMon ➡ FusionCompute Manager:7443 |  |
| [HPE Morpheus VM](https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring-installation.php) | HPE VME Manager | REST API | read-only | XorMon ➡ HPE VME Manager:443 |  |
| [IBM Power Systems](https://xormon.com/server/monitoring/IBM-Power-System/IBM-Power-monitoring-installation.php) | HMC | HMC REST API | read-only | XorMon ➡ HMC:443 |  |
| CMC | CMC REST API | not privileged account | XorMon ➡ CMC:443 (https) |  |
| OS agent | OS cmds | not privileged account | Agent ➡ XorMon:8162 | AIX,  PowerLinux |
| [VMware](https://xormon.com/server/monitoring/VMware/VMware-monitoring-installation.php) | vCenter | SDK CLI | read-only | XorMon ➡ vCenter:443 |  |
| OS agent | OS cmds | not privileged account | Agent ➡ XorMon:8162 | Linux, Solaris x86 |
| [Proxmox](https://xormon.com/server/monitoring/Proxmox/Proxmox-monitoring-installation.php) | Proxmox | REST API | read-only | XorMon ➡ Proxmox:8006 |  |
| [Nutanix](https://xormon.com/server/monitoring/Nutanix/Nutanix-monitoring-installation.php) | Prism Central | REST API | View | XorMon ➡ Prism:9440 |  |
| Prism Element | REST API | View | XorMon ➡ Prism:9440 |  |
| [Oracle VM](https://xormon.com/server/monitoring/Oracle-VM/OracleVM-monitoring-installation.php) | OVM Manager | REST API | admin | XorMon ➡ OracleVM:7002 |  |
| [Oracle Solaris](https://xormon.com/install-agent-Solaris.php) | OS agent | OS cmds | not privileged account | Solaris ➡ LPAR2RRD:8162 | Zone |
| [Oracle Solaris LDOM](https://xormon.com/install-agent-Solaris.php) | OS agent | OS cmds | not privileged account | LDOM ➡ LPAR2RRD:8162 | LDOM, Global Zone |
| [oVirt RHV OLVM](https://xormon.com/RedHat-Virtualization-monitoring-installation.htm) | oVirt server | ovirt\_engine\_history database | admin  (just hist db) | LPAR2RRD ➡ RHV:5432 |  |
| [Linux](https://xormon.com/install-agent-Linux.php) | OS agent | OS cmds | not privileged account | Linux ➡ XorMon:8162 |  |
| [MS Windows Server, Hyper-V](https://xormon.com/Microsoft-Windows-Hyper-V-monitoring.php) | Win Server, MS Hyper-V | WMI | read-only | Win Server ➡ XorMon:8162 |  |
| [XenServer / Citrix / XCP-ng](https://xormon.com/XenServer-monitoring-installation.php) | XenServer / Citrix / XCP-ng node | REST API |  | XenServer ➡ XorMon:443 |  |

## LAN

| Vendor | Switch type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| [Cisco](https://xormon.com/install-network-LAN.php) | LAN switch | read-only | SNMP v1,2,3 | XorMon ➡ switch:161 UDP |  |
| [Others](https://xormon.com/install-network-LAN.php) | LAN switch | read-only | SNMP v1,2,3 | XorMon ➡ switch:161 UDP |  |
| [Cisco Firewall](https://xormon.com/install-network-LAN.php#CiscoFirewall) | LAN switch | read-only | SNMP v1,2,3 | XorMon ➡ switch:161 UDP |  |
| [F5 Big-IP](https://xormon.com/install-network-LAN.php#F5) | Load balancer | Auditor | REST API | XorMon ➡ F5:443 TCP |  |
| [Fortinet](https://xormon.com/install-network-LAN.php#Fortinet) | LAN switch | read-only | REST API | XorMon ➡ FortiGate:443 TCP |  |
| [HPE Juniper](https://xormon.com/install-network-LAN.php#HPEJuniper) | Switch | read-only | REST API | XorMon ➡ Juniper:3443 TCP |  |
| [Palo Alto](https://xormon.com/install-network-LAN.php#PaloAlto) | Firewall | read-only | REST API | XorMon ➡ Palo Alto:9443 TCP |  |

## SAN

| Vendor | Switch type | User role | Interface | Used ports | 3rd party SW |
| --- | --- | --- | --- | --- | --- |
| [Brocade](https://xormon.com/install-network.php#SAN) | SAN switch | read-only | SNMP v1,2,3 | XorMon ➡ Brocade:161 UDP |  |
| [Brocade](https://xormon.com/install-network.php#SAN-RESTAPI) | SAN switch | read-only | REST API | XorMon ➡ Brocade:443 TCP |  |
| [QLogic](https://xormon.com/install-network.php#SAN) | SAN switch | read-only | SNMP v1,2,3 | XorMon ➡ QLogic:161 UDP |  |
| [Cisco](https://xormon.com/install-network.php#SAN) | MDS and Nexus | read-only | SNMP v1,2,3 | XorMon ➡ Cisco:161 UDP |  |
| [Brocade](https://xormon.com/install-network.php#SANnav) | SANnav | read only | REST API, Kafka | XorMon ➡ SANnav:443, Kafka ➡ XorMon:8081,9093 | Kafka |
