---
title: NetApp Monitoring
source: https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php
fetched: 2024-11-24
category: Storage
aliases:
  - https://xormon.com/NetApp-monitoring.php
---

# NetApp Monitoring

NetApp monitoring

XorMon, open source under GPL v3, monitors NetApp FAS, AFF and ASA, E/EF-series and StorageGRID through the REST API of the storage, on port 443 or 8443 with a non-privileged user, and also lists ONTAP Select. It graphs IO, data throughput, latency and capacity per pool and volume, plus node, port and drive statistics.

## Which NetApp storage systems does XorMon monitor?

**XorMon monitors NetApp FAS, AFF and ASA in C-mode (CDOT), the E/EF-series and StorageGRID, each read through the REST API of the storage, and lists ONTAP Select with its own installation tab.**

FAS, AFF and ASA systems without the REST API, FAS 7-mode and the SANtricity CLI method for the E/EF-series are supported by STOR2RRD, a legacy tool. XorMon is its full-stack successor, and all new development goes into XorMon.

Sources: [installation tabs below](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI), updated 2026-11-07, [Storage monitoring](https://xormon.com/Storage-performance-monitoring.php), updated 2026-11-06, and [Not supported yet](https://xormon.com/not-supported-devices.php), updated 2026-10-04.

## Which NetApp performance metrics does XorMon collect?

**On FAS, AFF and ASA, XorMon graphs IO, data throughput and latency per pool, volume, LUN, drive and SVM, plus IO and data per Qtree and node, protocol statistics (CIFS, NFS, iSCSI, FCP) and CPU per node.**

Besides [IO](https://xormon.com/glossary.php#term-iops), [throughput](https://xormon.com/glossary.php#term-throughput) and [latency](https://xormon.com/glossary.php#term-storage-latency), [pools](https://xormon.com/glossary.php#term-storage-pool) have capacity and block size, the E/EF-series is graphed per pool, volume and host, and StorageGRID adds node capacity, CPU, memory, network, S3, Swift, ILM and load balancer metrics. [Snapshot](https://xormon.com/glossary.php#term-snapshot) configuration and health status are monitored on FAS, AFF and ASA, a feature disabled by default.

Sources: [Feature matrix](https://xormon.com/feature-matrix.php), NetApp tab, and [Storage snapshot](https://xormon.com/Storage-snapshot.php), updated 2026-10-19.

## Can XorMon monitor NetApp SolidFire?

**Not yet: NetApp SolidFire is on the list of technologies not yet implemented in XorMon, and it is supported by STOR2RRD, a legacy tool.**

The SolidFire tab on this page points to STOR2RRD, and the [voting page](https://xormon.com/voting.php) lets users ask for missing device support, more votes meaning a higher priority.

Sources: [installation tabs below](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#SolidFire), updated 2026-11-07, and [Not supported yet](https://xormon.com/not-supported-devices.php), updated 2026-10-04.

## How does XorMon connect to NetApp storage?

**XorMon reads the data through the REST API of the storage, on port 443 (HTTPS) for FAS, AFF, ASA and StorageGRID, and on port 8443 for the E/EF-series.**

On FAS, AFF and ASA, a dedicated xormon user gets read-only access, and StorageGRID needs no privileged access, since the account only reads system metrics through the primary Admin Node. On the E/EF-series, the REST API provides more metrics than the SANtricity CLI without third-party software, and the SANtricity Web Service Proxy is also supported as a data source.

Sources: [installation tabs below](https://xormon.com/storage/monitoring/NetApp/NetApp-monitoring.php#NETAPPC-RESTAPI), updated 2026-11-07, and [XorMon deployment](https://xormon.com/install-ng.php).

## Key points

- Monitors NetApp FAS, AFF, ASA, E/EF-series and StorageGRID through the storage REST API; ONTAP Select has its own installation tab.
- Port 443 for FAS, AFF, ASA and StorageGRID, port 8443 for the E/EF-series, with a non-privileged user.
- IO, data throughput and latency per pool, volume, LUN, drive and SVM on FAS, AFF and ASA; per pool, volume and host on the E/EF-series.
- SolidFire, FAS 7-mode and the ONTAPI method are supported by STOR2RRD, a legacy tool.
- Health status, performance and hardware event alerts, open source license (GPL v3).

## Installation and configuration for NetApp

Tabs on this page: FAS/AFF/ASA: REST API, E/EF-series, StorageGRID, ONTAPI Select, FAS/AFF/ASA: ONTAPI, FAS 7-mode, SolidFire.

## FAS/AFF/ASA: ONTAPI

NetApp FAS/AFF/ASA monitoring via ONTAPI is supported by [STOR2RRD](https://stor2rrd.com/NetApp-monitoring.php#NETAPPC), a legacy tool, only so far.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.
[List of not supported technologies yet](https://xormon.com/not-supported-devices.php)

## FAS 7-mode

NetApp FAS 7-mode monitoring is supported by [STOR2RRD](https://stor2rrd.com/NetApp-monitoring.php#NETAPP7), a legacy tool, only so far.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.
[List of not supported technologies yet](https://xormon.com/not-supported-devices.php)

## SolidFire

NetApp SolidFire monitoring is supported by [STOR2RRD](https://stor2rrd.com/NetApp-monitoring.php#SolidFire), a legacy tool, only so far.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.
[List of not supported technologies yet](https://xormon.com/not-supported-devices.php)

## ONTAPI Select

Follow "FAS C-mode / AFF A-series" install instructions

## E/EF-series

Storage access can be done via 2 different ways:

- **REST API** use it on new models which support it, it provides more data metrics and is not necessary install 3rd part SW
- **SANtricity** CLI works on all models

Netapp's SANtricity Web Service Proxy is also supported as the REST API data source, use 08.40.60.01+ firmware.

SANtricity method is supported by [STOR2RRD](https://stor2rrd.com/NetApp-monitoring.php#Eseries) only so far.

#### Configuration

- Allow access from the XorMon host to the NetApp storage on port 8443.
- Storage user: either use pre-defined user 'monitor' which has **monitor** role or create 'xormon' under same role
  Change its password if necessary through the storage UI.

#### XorMon storage configuration

- Add storage into configuration from the UI:
  Settings icon ➡ Storage ➡ New ➡ Vendor:device ➡ NetApp E/EF-series

  |  |
  | --- |
  | NetApp E-series Storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## FAS/AFF/ASA: REST API

The program uses NetApp REST API data from the storage.
**Note NetApp REST API is available since NetApp ONTAPI 9.12.1, use ONTAPI method for older firmwares**
ONTAPI method is actually supported only via [STOR2RRD](https://stor2rrd.com/NetApp-monitoring.php#NETAPPC)

#### Storage access

- Allow access from the XorMon host to the NetApp storage on port 443.
- Login to C-mode NetApp system as admin and create user with read-only access for performance monitoring:

  ```
  # Create xormon user, enable REST API access
  Cmode::> security login create -username xormon -role readonly -application http -authmethod password

  Cmode::> security login show -user-or-group-name xormon
                                                                   Second
  User/Group                 Authentication                 Acct   Authentication
  Name           Application Method        Role Name        Locked Method
  -------------- ----------- ------------- ---------------- ------ --------------
  xormon         http        password      readonly         no     none
  ```

  Or you can use ONTAPI System Manager to do the same:

  |  |
  | --- |
  | ONTAPI - create REST API user |

  (example uses 'stor2rrd' user but use 'xormon' preferably)
- Make sure that web services are started, again under admin account

  ```
  Cmode::> system services web show
    External Web Services: true
                   Status: online
       HTTP Protocol Port: 80
      HTTPS Protocol Port: 443
             HTTP Enabled: true
  ```
- Make sure that NetApp build in firewall does not filter it:

  ```
  Cmode::> firewall policy show -policy mgmt -instance -service http,https
    Vserver Name: Cmode
        Policy: mgmt
       Service: http
    Allowed IPs: 0.0.0.0/0
       IPspace: Default

    Vserver Name: Cmode
        Policy: mgmt
       Service: https
    Allowed IPs: 0.0.0.0/0
       IPspace: Default

  Cmode::> net int show -vserver Cmode -lif cluster_mgmt
    --> interfaces must have: Firewall Policy: mgmt
  ```

#### XorMon storage configuration

- Add storage into configuration from the UI:
  Settings icon ➡ Storage ➡ New ➡ Vendor:device ➡ NetApp FAS CDOT (REST API)

  |  |
  | --- |
  | NetApp Storage monitoringREST API |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## StorageGRID

It gets data from NetApp StorageGRID via REST API.

#### Storage connectivity

- STOR2RRD communicates with NetApp StorageGRID primary Admin Node IP address (same as the management Web UI IP address). Protocol: https/443
  Optionally, you can specify a non-primary Admin Node IP address as well for high availability.
  Allow access from the XorMon host to the NetApp storage on port 443
- Storage user
  - NOTE: XorMon does not need a privileged access to NetApp StorageGRID.
    NetApp StorageGRID "Admin User" is a type of system account used for various maintenance tasks.
    The account created for XorMon has access only to system metrics.
  - Create new Admin Group
    Configuration ➡ Admin Groups

    |  |
    | --- |
    | Storage user management |

    Add new group

    |  |
    | --- |
    | Storage user management |

    Add "Metrics Query" permission

    |  |
    | --- |
    | Storage user management |

    (example uses 'stor2rrd' user but use 'xormon' preferably)
  - Create new Admin User
    Configuration ➡ Admin Users

    |  |
    | --- |
    | Storage user management |

    Create new user

    |  |
    | --- |
    | Storage user management |

    Assign previously created Admin Group to new user

    |  |
    | --- |
    | Storage user management |

#### XorMon storage configuration

- Add storage into configuration from the UI:
  Settings icon ➡ Storage ➡ New ➡ Vendor:device ➡ NetApp StorageGRID

  |  |
  | --- |
  | NetApp StorageGRID monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

XorMon monitors storage from other vendors too: see [storage performance monitoring](https://xormon.com/Storage-performance-monitoring.php) for every supported system.
