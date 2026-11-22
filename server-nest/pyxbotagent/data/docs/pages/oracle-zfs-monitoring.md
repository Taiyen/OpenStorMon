---
title: Oracle ZFS Monitoring
source: https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php
fetched: 2024-11-24
category: Storage
aliases:
  - https://xormon.com/Oracle-ZFS-monitoring.php
---

# Oracle ZFS Monitoring

Oracle monitoring

Oracle ZFS monitoring in XorMon gets data from Oracle ZFS Storage via REST API. XorMon creates additional datasets on the storage, grouped into worksheets, to get more detailed performance data. It graphs pool, volume, drive, port, node, host and filesystem statistics, with cache, CPU, health status and alerts.

## Which Oracle storage systems does XorMon monitor?

**XorMon monitors Oracle ZFS Storage via REST API; it does not support Oracle Exadata directly via any API, and covers it with the [OS agent](https://xormon.com/server/monitoring/Linux/Linux-agent.php) installed on each Exadata node.**

The [Custom Group](https://xormon.com/custom_groups.php) feature puts the node data together to get the overall performance picture of the Exadata box. Oracle ZFS and Oracle Exadata are both listed among the supported storage systems.

Sources: [Storage monitoring](https://xormon.com/Storage-performance-monitoring.php), updated 2026-11-07, and [ZFS and Exadata tabs below](https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php), updated 2026-11-10.

## Which ZFS performance metrics does XorMon monitor?

**Per [pool](https://xormon.com/glossary.php#term-storage-pool), XorMon graphs capacity, [IO](https://xormon.com/glossary.php#term-iops), [data](https://xormon.com/glossary.php#term-throughput) and block size; per volume, IO, data and block size; per node, IO, data, [latency](https://xormon.com/glossary.php#term-storage-latency) and cache.**

The Oracle tab of the feature matrix also lists drive IO and data, port data, host IO and data, filesystem data, CPU system, health status, and performance and hardware event alerting. The datasets XorMon creates on the storage cover ARC and L2ARC cache, CPU, iSCSI, FC, NFS and SMB protocols, and backend disk IO. OpenZFS monitoring is done through the OS agent.

Sources: [Feature matrix](https://xormon.com/feature-matrix.php), Oracle tab, [Oracle ZFS worksheets and datasets](https://xormon.com/Oracle-ZFS_Worksheets_and_datasets.php), updated 2026-06-19, and [OpenZFS monitoring](https://xormon.com/storage/monitoring/OpenZFS/OpenZFS-monitoring.php), updated 2026-11-06.

## How does XorMon connect to Oracle ZFS Storage?

**XorMon connects from the XorMon host to the Oracle ZFS storage via REST API on port 215, on both storage controllers (nodes).**

It uses a dedicated storage user with create and read rights, because XorMon creates its own datasets on the storage during the first run. The XorMon deployment table also lists Oracle ZFS with REST API, read and create rights, and port 215.

Sources: [installation steps below](https://xormon.com/storage/monitoring/Oracle/Oracle-ZFS-monitoring.php#Oracle-ZFS), updated 2026-11-10, and [XorMon deployment](https://xormon.com/install-ng.php).

## Key points

- Collects Oracle ZFS Storage data via REST API from both storage controllers.
- Creates additional datasets, grouped into worksheets, automatically during the first run.
- Pool: capacity, IO, data and block size; node: IO, data, latency and cache.
- Volume, drive, port, host and filesystem statistics, plus CPU, health status, and performance and hardware event alerts.
- Oracle Exadata: OS agent on each node, with node data put together in a Custom Group.

## Installation and configuration for Oracle ZFS and Oracle Exadata

Tabs on this page: ZFS, Exadata.

## Exadata

XorMon does not support Oracle Exadata directly via any API, but you can install on each Exadata node the [OS agent](https://xormon.com/server/monitoring/Linux/Linux-agent.php) and then make their node data together via the [Custom Group](https://xormon.com/custom_groups.php) feature to get the overall performance picture of the Exadata box.

## ZFS

It gets data from Oracle ZFS via REST API.
Note that very old firmwares like 2013.06.05.3.0,1-1.14 are not supported.

Oracle ZFS Storage is collecting only a limited set of storage metrics by default.
XorMon needs to create additional datasets necessary to get more detailed performance data from the storage.
Datasets are grouped into several Worksheets named STOR2RRD\_\*, all are created automatically during the first run.
[Worksheets and datasets used by XorMon](https://xormon.com/Oracle-ZFS_Worksheets_and_datasets.php)

#### Storage connectivity

- Allow access from the XorMon host to the Oracle ZFS storage on port 215 on both storage controllers (nodes)
- Create user "xormon" with Analytics create and access role on ZFS Storage nodes
  - Login to ZFS management GUI
  - Go to Configuration -> Users
  - *Add new role*
    - Name: "XORMON"
    - Description: "XorMonMonitoring"
    - Scope: "Analytics"
    - List of drilldowns: "\*"
    - Select: create and read
      ![Oracle ZFS monitloring role](https://xormon.com/pics/storage/monitoring/Oracle-ZFS-monitoring_group.jpg)

      (example uses 'STOR2RRD' user but use 'XORMON' preferably)
  - *Create user*
    - Type: "local"
    - Username: "xormon"
    - User ID: any
    - Full Name: "XorMon Monitoring"
    - Password: any
    - Leave "Kiosk" and "session annotation" options unchecked.
    - Select "XORMON" role for the user
      ![Oracle ZFS monitloring user](https://xormon.com/pics/storage/monitoring/Oracle-ZFS-monitoring_user.jpg)

      (example uses 'stor2rrd' user but use 'xormon' preferably)

#### XorMon storage configuration

- Add storage into configuration from the UI:
  Settings icon ➡ Storage ➡ New ➡ Vendor:device ➡ Oracle ZFS

  |  |
  | --- |
  | Oracle ZFS storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

Running arrays from several vendors? XorMon can [monitor your storage systems in one place](https://xormon.com/Storage-performance-monitoring.php).
