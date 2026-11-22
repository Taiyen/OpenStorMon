---
title: Storage Performance Monitoring
source: https://xormon.com/Storage-performance-monitoring.php
fetched: 2026-11-09
category: Storage
---

# Storage Performance Monitoring

Storage performance monitoring for IBM, Dell EMC, NetApp, HPE and more

Storage monitoring tracks the performance, capacity and health of storage arrays, from pools and volumes down to drives and ports. XorMon, open source under GPL v3, monitors storage from NetApp, IBM, HPE, Lenovo, Dell EMC, Hitachi, Huawei and other vendors, and graphs IO, data throughput, latency and capacity.

## What is storage monitoring?

**Storage monitoring is the continuous tracking of the performance, capacity and health of storage systems, so that slow volumes, filling pools and failing components are found before applications are affected.**

The Storage Overview is a single report for capacity and performance: capacity per pool, and IOPS, data throughput and latency for the last day, week and month, downloadable as PDF or scheduled from the reporter. The health status dashboard covers all supported technologies, and storage also has its own local health status. LPAR2RRD and STOR2RRD are legacy tools. XorMon is their full-stack successor, and all new development goes into XorMon. Per the [Migration](https://xormon.com/data-migration.php) page, LPAR2RRD and STOR2RRD can run alongside XorMon on the same devices during the move, device definitions can be imported, and the XorMon license is covered, at no extra fee, by the existing support contract of enterprise edition customers of those tools for the same environment size. Performance history is not migrated.

Sources: [Storage overview](https://xormon.com/storage_overview.php) and [Health status](https://xormon.com/healthstatus.php), both updated 2026-05-04, [About Xorux](https://xormon.com/about-us.php), and [Migration](https://xormon.com/data-migration.php), updated 2026-07-26.

## Which storage systems can XorMon monitor?

**XorMon supports storage from NetApp, IBM, HPE, Lenovo, Dell EMC, Hitachi and Huawei, and from other vendors such as Everpure (Pure Storage), Fujitsu, Infinidat, Cohesity and Synology.**

The list below names 100 storage products and product families, from NetApp ONTAP Select and IBM FlashSystem to Hitachi VSP One Block and Huawei OceanStor Dorado, and each entry links to its vendor page. Fibre Channel switches from Broadcom (Brocade), Cisco and QLogic are covered on the [SAN monitoring](https://xormon.com/SAN-performance-monitoring.php) page. Storage Topology maps the physical interconnection of storage devices, servers and SAN switches at the FC port level.

Sources: [SAN monitoring](https://xormon.com/SAN-performance-monitoring.php), updated 2026-11-02, and [Storage Topology](https://xormon.com/SAN_Topology-storage.php), updated 2026-10-07.

## Which storage performance metrics does XorMon collect?

**XorMon graphs storage performance per subsystem, such as pools, volumes, drives, ports and hosts, with metrics such as IO, data throughput and latency; the exact set depends on the storage model.**

The feature matrix has one tab per vendor, with a column per storage family: for Dell EMC PowerMax and VMAX, it lists capacity, IO, data, latency and block size at pool level. The heatmap shows storage pools and volumes in a table colored by their response time (latency) during the last hour, refreshed every hour; each storage tier has its own thresholds. The data frequency table lists a sample rate and a data collection interval of 5 minutes for storage, with a data source that depends on the storage model.

Sources: [Feature matrix](https://xormon.com/feature-matrix.php), [Heatmap](https://xormon.com/heatmap.php) and [Data frequency](https://xormon.com/data-frequency.php), the last two updated 2026-05-04.

## How does XorMon track storage capacity and alert on problems?

**Capacity is reported per pool, Enhanced Predictions forecasts capacity usage, and XorMon alerting can use any metric the tool collects, for example volume latency.**

Detailed capacity monitoring, with formatted, raw, replication, snapshot, virtual, deduplication, compressed and spare capacity per storage total, pool and tier, is available for IBM Storwize, SVC and FlashSystem, Lenovo V Series, Inspur AS5600, 5500, 2600 and 2200, Hitachi VSP and VSP-G, HPE XP7 and XP8, and HPE Primera and 3PAR. The Enhanced Predictions storage capacity table shows the days left until 90% and 100%. A storage alert group selects volumes by regex, a metric such as latency and a threshold. In XorMon, event alerting sends an alert when a device turns red in the global health status dashboard, and a clear alert when it turns green again.

Sources: [Capacity monitoring](https://xormon.com/capacity.php), [Enhanced Predictions](https://xormon.com/Enhanced-Predictions.php), [Storage overview](https://xormon.com/storage_overview.php) and [Health status](https://xormon.com/healthstatus.php), all updated 2026-05-04, and [Alerting](https://xormon.com/alerting.php), updated 2026-10-13.

## Key points

- Monitors storage from NetApp, IBM, HPE, Lenovo, Dell EMC, Hitachi, Huawei and other vendors.
- Graphs pools, volumes, drives, ports and hosts with IO, data throughput and latency, depending on the model.
- 5 minute sample rate and data collection interval for storage in the data frequency table.
- Storage Overview, heatmap, capacity predictions and an FC port level Storage Topology.
- Alerts on any collected metric, free open source license (GPL v3).

## Supported storage systems by vendor

You can see what is monitored on [XorMon demo](https://xormon.com/demo.php).
Have not you found your storage supported? Let us know via [voting](https://xormon.com/voting.php).

#### NetApp

- [NetApp AFF A-series](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI)
- [NetApp ASA A-series](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI)
- [NetApp E/EF-series](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#Eseries)
- [NetApp FAS (CDOT)](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI)
- [NetApp ONTAP Select](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI)
- [NetApp StorageGRID](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#StorageGRID)

#### IBM

- [IBM Cloud Object Storage](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#COS)
- [IBM DS3xxx, 4xxx, 5xxx](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#DS5K)
- [IBM Elastic Storage Server (ESS)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE)
- [IBM FlashSystem 9XXX, 7XXX, 5XXX](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000)
- [IBM FlashSystem A9000](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV)
- [IBM FlashSystem CXXX](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000)
- [IBM FlashSystem V9000, V840, 900, 840](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000)
- [IBM Storage Ceph](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#CEPH)
- [IBM Storage Defender Data Protect](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#StorageDefender)
- [IBM Storage Accelerate (XIV)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV)
- [IBM Storage Virtualize (SVC)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC)
- [IBM Storage Scale (GPFS)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE)
- [IBM Storwize family (V7000, V7000-Unified, V5000, V3700)](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000)
- [IBM System Storage DS8000, DS6800](https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#DS8000)

#### HPE

- [HPE Alletra 9000/6000/5000](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR)
- [HPE Alletra Storage MP](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE)
- [HPE MSA](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#MSA-WBI)
- [HPE Nimble](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE)
- [HPE Primera](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR)
- [HPE StorageWorks XP7 / XP8](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#XP7)
- [HPE StoreOnce](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#STOREONCE)
- [HPE StoreServ 3PAR](https://xormon.com/storage/monitoring/HPE/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#PAR)

#### Lenovo

- [Lenovo Ceph Storage Solutions](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#CEPH)
- [Lenovo ThinkSystem DE Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DEseries)
- [Lenovo ThinkSystem DG Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DM-RESTAPI)
- [Lenovo ThinkSystem DM Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DM-RESTAPI)
- [Lenovo ThinkSystem DS Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#DS-WBI)
- [Lenovo Storage V Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#Storwize)
- [Lenovo Storage S Series](https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#S2200-WBI)

#### Dell EMC²

- [Dell EMC² DataDomain](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#DATADOMAIN)
- [Dell EMC² ECS](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS)
- [Dell EMC² ExtremIO](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#XTREMIO)
- [Dell EMC² Isilon](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ISILON)
- [Dell EMC² Metro node](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Metronode)
- [Dell EMC² ObjectScale](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS)
- [Dell EMC² PowerFlex](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERFLEX)
- [Dell EMC² PowerMax](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX)
- [Dell EMC² PowerProtect](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#DATADOMAIN)
- [Dell EMC² PowerScale](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ISILON)
- [Dell EMC² PowerStore](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERSTORE)
- [Dell EMC² PowerVault ME4 Series](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4-WBI)
- [Dell EMC² PowerVault ME5 Series](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4-WBI)
- [Dell EMC² ScaleIO](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERFLEX)
- [Dell EMC² Unity](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#UNITY)
- [Dell EMC² VMAX](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX)
- [Dell EMC² VPLEX](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VPLEX)
- [Dell PowerVault MD3000](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4-WBI)
- [Dell SC Series (Compellent)](https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Compellent)

#### Hitachi

- [Hitachi Data Systems HCP](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HCP)
- [Hitachi Data Systems HNAS](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HNAS)
- [Hitachi Data Systems VSP](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP 5000](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP E](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP F](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP G](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP H](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)
- [Hitachi Data Systems VSP One Block](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG)

#### Huawei

- [Huawei OceanDisk](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanProtect Backup Storage](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor A series](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor V3 series](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor V5 series](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor Dorado V3 series](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor Dorado All-Flash](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor Hybrid Flash](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)
- [Huawei OceanStor Pacific](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#Pacific)
- [Huawei OceanStor Pacific NAS](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#PacificNAS)
- [Huawei OceanProtect Backup Storage](https://xormon.com/storage/monitoring/Huawei/Huawei-OceanStor-Dorado-monitoring.php#OceanStor)

#### Other Vendors

- [Ceph](https://xormon.com/storage/monitoring/Ceph/Ceph-monitoring.php)
- [Cloudian](https://xormon.com/storage/monitoring/Cloudian/Cloudian-monitoring.php)
- [Cohesity DataProtect](https://xormon.com/storage/monitoring/Cohesity/Cohesity-monitoring.php)
- [DataCore SANsymphony](https://xormon.com/storage/monitoring/DataCore/DataCore-SANsymphony-monitoring.php)
- [DDN EXAScaler](https://xormon.com/storage/monitoring/DDN/DDN-monitoring.php)
- [Dot Hill/Seagate AssuredSAN](https://xormon.com/storage/monitoring/DotHill/DotHill-monitoring.php)
- [Everpure (Pure Storage) FlashArray](https://xormon.com/storage/monitoring/PureStorage/PureStorage-monitoring.php#FlashArray)
- [Everpure (Pure Storage) FlashBlade](https://xormon.com/storage/monitoring/PureStorage/PureStorage-monitoring.php#FlashBlade)
- [ExaGrid Tiered Backup Storage](https://xormon.com/storage/monitoring/ExaGrid/ExaGrid-Tiered-Backup-Storage-monitoring.php)
- [Fujitsu ETERNUS](https://xormon.com/storage/monitoring/Fujitsu/Fujitsu-ETERNUS-monitoring.php)
- [Infinidat InfiniBox](https://xormon.com/storage/monitoring/INFINIDAT/INFINIDAT-Infinibox-monitoring.php)
- [Inspur AS 5500/5300/2600/2200](https://xormon.com/storage/monitoring/Inspur/Inspur-monitoring.php)
- [iXsystems FreeNAS](https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php)
- [iXsystems TrueNAS](https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php)
- [Microsoft S2D](https://xormon.com/storage/monitoring/Microsoft/Microsoft-Windows-S2D-monitoring.php)
- [OpenZFS](https://xormon.com/storage/monitoring/OpenZFS/OpenZFS-monitoring.php)
- [Oracle Exadata](https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php#Oracle-Exadata)
- [Oracle ZFS](https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php#Oracle-ZFS)
- [QNAP NAS](https://xormon.com/storage/monitoring/QNAP/QNAP-monitoring.php)
- [Quantum QXS](https://xormon.com/storage/monitoring/Quantum/Quantum-StorNext-monitoring.php#WBI)
- [Quantum StorNext Q-Series](https://xormon.com/storage/monitoring/Quantum/Quantum-StorNext-monitoring.php#WBI)
- [Qumulo](https://xormon.com/storage/monitoring/Qumulo/Qumulo-monitoring.php)
- [Red Hat Ceph Storage](https://xormon.com/storage/monitoring/RedHat/RedHat-Ceph.php)
- [Rubrik](https://xormon.com/storage/monitoring/Rubrik/Rubrik-monitoring.php)
- [Scality Ring](https://xormon.com/storage/monitoring/Scality/Scality-monitoring.php)
- [Seagate Exos X](https://xormon.com/storage/monitoring/Seagate/Seagate-monitoring.php)
- [Synology](https://xormon.com/storage/monitoring/Synology/Synology-monitoring.php)
