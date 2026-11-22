---
title: Hitachi VSPG VSP HUS AMS HNAS Monitoring
source: https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php
fetched: 2024-11-24
category: Storage
aliases:
  - https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php
---

# Hitachi VSPG VSP HUS AMS HNAS Monitoring

Hitachi monitoring

XorMon, open source under GPL v3, monitors Hitachi storage: VSP G/F/E/H, VSP 5000, VSP One Block, VSP and HUS-VM, plus HNAS and HCP. It graphs IO, data throughput and latency per pool, volume, port or host, depending on the model, tracks capacity, and alerts on performance and hardware events.

## Which Hitachi storage systems does XorMon monitor?

**XorMon monitors the Hitachi VSP G/F/E/H, VSP 5000, VSP One Block, VSP and HUS-VM family, as well as HNAS and HCP.**

The Hitachi VSP REST API page lists the supported storage systems with a minimum firmware level for each, from VSP Gx00 and Fx00 models to Virtual Storage Platform and Unified Storage VM. LPAR2RRD and STOR2RRD are legacy tools. XorMon is their full-stack successor, and all new development goes into XorMon. STOR2RRD device definitions can be imported into XorMon. Hitachi HUS and AMS are covered on the HUS / AMS tab of the installation tabs below, which states that HUS monitoring is supported by STOR2RRD, a legacy tool, only so far.

Sources: [Hitachi VSP REST API](https://xormon.com/Hitachi-VSPG-REST_API.php), updated 2026-05-04, [HUS / AMS tab](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HUS), updated 2026-11-02, [About Xorux](https://xormon.com/about-us.php), and [Migration](https://xormon.com/data-migration.php), updated 2026-07-26.

## Which Hitachi storage metrics does XorMon collect?

**For the VSP and HUS-VM family, XorMon graphs IO, data throughput and latency per pool, volume, port and host, with capacity per pool and volume, cache hit per volume, and cache write pending and usage rate.**

For HNAS, the Hitachi tab of the feature matrix lists data, latency and NFS operations per pool, and CPU, memory, IO, data and latency per node; for HCP, IO, data and capacity per tenant and namespace. Health status is marked for VSP, HNAS and HCP. Copy services and storage snapshots are covered for VSP 5000 and VSP One Block, among other VSP models.

Sources: [Feature matrix](https://xormon.com/feature-matrix.php), Hitachi tab, [Copy Services monitoring](https://xormon.com/copyservices-monitoring.php), updated 2026-10-13, and [Storage snapshot](https://xormon.com/Storage-snapshot.php), updated 2026-10-19.

## How does XorMon collect data from Hitachi storage?

**For VSP models, XorMon reads data through the storage REST API with the Hitachi Export Tool, through Hitachi Configuration Manager with the Export Tool, or through Hitachi Ops Center; HNAS and HCP are read through their own REST APIs.**

The REST API method needs TCP ports 1099 and 443, a read-only xormon user, an Export Tool version that matches the SVP firmware, and the HDS Performance Monitor License on each array; the sample interval must be set to 5 minutes. Hitachi Configuration Manager enables REST API access for older systems such as the VSP G1000 or VSP G200/400. The Ops Center method needs Hitachi Ops Center 10.8 or later and no Export Tool. HNAS is read on port 8444, preferably with a read-only API key; HCP uses its REST API on port 9090, plus SNMP for event logs and health status.

Source: [installation tabs below](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPG), updated 2026-11-02.

## How does XorMon keep Hitachi storage data and alert on problems?

**Storage data is sampled and collected every 5 minutes and kept for up to 3 years as daily averages, and the feature matrix marks performance and hardware event alerting for VSP, HNAS and HCP.**

Storage data is kept as 5 minute averages for 3 months, 1 hour averages for 6 months, 6 hour averages for 1 year and daily averages for 3 years. Detailed capacity monitoring per storage total, pool and tier is available for Hitachi VSP and VSP-G. Any collected metric can be used for alerting: a storage alert group selects volumes by regex, a metric such as latency and a threshold. Event alerting raises an alert when a device turns red in the global health status dashboard, and a clear alert when it turns green again.

Sources: [Data frequency](https://xormon.com/data-frequency.php) and [Data retention](https://xormon.com/data_retention.php), both updated 2026-05-04, [Storage monitoring](https://xormon.com/Storage-performance-monitoring.php), updated 2026-11-02, and [Alerting](https://xormon.com/alerting.php), updated 2026-10-13.

## Key points

- Monitors Hitachi VSP G/F/E/H, VSP 5000, VSP One Block, VSP and HUS-VM, plus HNAS and HCP.
- Graphs IO, data throughput and latency per pool, volume, port and host on the VSP and HUS-VM family.
- Reads VSP data through the REST API and Export Tool, Configuration Manager or Hitachi Ops Center.
- 5 minute sample rate; storage data kept up to 3 years as daily averages.
- Alerts on any collected metric, free open source license (GPL v3).

## Installation and configuration by Hitachi storage family

Tabs on this page: VSP G/F/E/H / VSP 5000 / VSP / HUS-VM/ VSP one block, HCP, HNAS, HUS / AMS.

## HUS / AMS

HUS monitoring is supported by [STOR2RRD](https://stor2rrd.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HUS), a legacy tool, only so far.

Do you want to let us know your priorities? [Vote](https://xormon.com/voting.php) for your missing features and device support. More votes, bigger priority for us.
[List of not supported technologies yet](https://xormon.com/not-supported-devices.php)

## HNAS

The product uses the HNAS File Storage Native REST API interface provided by the NAS File OS to retrieve all necessary data.

#### Storage connectivity

Enable access from the XorMon host to the HNAS REST API server on port 8444.

Acquiring the correct IP address:
All requests to the REST API server must be sent via a publicly accessible admin services IP address.
This will normally be the same address that the SMU or File Administrator uses to communicate with the system it is managing.
Any address associated with an EVS type of admin can be used, as long as it is accessible from the client that will be making REST requests.

- **Hitachi NAS Platform**
  Either obtain the address from the Managed Server settings on the SMU associated with the system or using the HNAS CLI interface and use the evsipaddr -l command to obtain a list of all IP addresses.
- **VSP One File**
  Either obtain the address from Managed Servers on the System Administrator associated with the system or using the VSP One File CLI interface and use the evsipaddr -l command to obtain a list of all IP addresses.
- **VSP N series and VSP Gx00 and Fx00 with NAS modules**
  Any accessible admin services address can be used in the same way as for the NAS Platform and VSP One File, and additionally the controller addresses can also be used. The controller addresses can be obtained via the service processor (SVP) and are described as the GUM IP addresses or from the SMU associated with the system, from the IP Addresses page in the Network Configuration section. The addresses are at the top of the page, under the Unified Management IP Addresses heading.

#### Authenticating with the REST API server

Credentials can be either a user/password combination or an API key.

- Access via API key is the preferred method, and keys can be generated as follows:
  1. Log in to the server CLI as an administrative user.
  2. ```
     system1:$ apikey-create "xormon"
     ```

     Please make a note of this new API Key, as it is not possible to display the full key again.
     Only the prefix and description can be displayed in the future.
     New key: `<api-key>`
  3. Configure an access apikey with read-only privileges

     ```
     system1:$ apikey-update --description xormon --remove-access full-access
     system1:$ apikey-update --description xormon --add-access native-rest-read
     ```
- Access via user/password
  Create a new user xormon with read-only privileges

  ```
  system1:$ user add xormon  USER
  ```

#### XorMon storage configuration

- Add storage into configuration from the UI:
  XorMon UI ➡ Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Hitachi HNAS

  |  |
  | --- |
  | Hitachi HNAS Storage monitoring |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## HCP

XorMon uses Hitachi HCP REST API interface natively provided by the storage to get configuration and performance data.
Event logs and health status is obtained via SNMP.

#### Storage connectivity

- Allow access from the XorMon host to the Hitachi HCP storage on port 161 (UDP) and 9090 (API)
- Storage users
  1. Create global user (stor2rrd in this case for example) for access to the storage with **Monitor** role.

  |  |
  | --- |
  | Storage user management global |

  2. Create additional user in each monitored Tenant with **Monitor** role.

  |  |
  | --- |
  | Storage user management tenant |
- Allow Management API access from XorMon hosts/network/globaly for storage and each tenant

  |  |
  | --- |
  | Storage user management access |
- Enable SNMP:

  |  |
  | --- |
  | Storage user management SNMP |

#### XorMon storage configuration

- Add storage into configuration from the UI:
  XorMon UI:Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Hitachi ➡ HCP

  |  |
  | --- |
  | Hitachi HCP Storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

## VSP G/F/E/H / VSP 5000 / VSP / HUS-VM/ VSP one block

#### Hitachi VSP G/F/E/H/5000/one block, HUS-VM monitoring setups

1. [REST API, Export Tool](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPGREST): use it on new models which support it, it has much easier setup
2. CCI, SNMP, Export Tool: it works on all models (supported in [STOR2RRD](https://stor2rrd.com) only)
3. [Hitachi Configuration Manager REST API / Export Tool](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#VSPGHCM)
4. [Hitachi Ops Center](https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HitachiOpsCenter)

|  |
| --- |
| [Hitachi VSP monitoring scenarios](https://xormon.com/pics/storage-monitoring/Hitachi-VSP-monitoring-scenarios-5.jpg) |

### 1. Hitachi VSP REST API, Export Tool

[Supported models](https://xormon.com/Hitachi-VSPG-REST_API.php)

#### Prerequisites

- Allow communication from XorMon host to all Hitachi VSP storage SVP IP and nodes on TCP port **1099**.
  Nodes IP, allow TCP port **443**.
  At least VSP 5500 has not available Nodes, then use SVP IP instead and allow also TCP port **443**.
  New storage devices do not have SVP, put **Node1** IP/hostname into SVP field.
- Storage configuration:
  Create user xormon on the storage, read only access
  For newer models (like Hitachi VSP One Block), the user role Storage Administrator (Performance Management) is required. [Read more](https://xormon.com/Hitachi-CCI-Export-Tool_troubleshooting.php).
  Do not use shell special characters like #!?|$\*[]\{}`"'& in the password, use ;:.+-%@ instead.

  You can also [follow this docu](https://xormon.com/userfiles/file/Hitachi-arrays-setup.pdf) to fully prepare storage for monitoring

#### Installation of Hitachi Export Tool

It is typically located on a CD that comes packaged with the Service Processor on the HDS USP Array. The Export Tool can also be obtained by contacting HDS support.
(CD location: /ToolsPack/ExportTool)

You can also download it from [Hitachi web site](https://xormon.com/Hitachi-Export-Tool-download.php)
Hitachi produces a new Export Tool for each release of the firmware. So unless you make sure all of the storage are running on the same firmware version then you will need to obtain the appropriate version of the Export Tool to meet the firmware version you are running at the site.

Find our firmware release of your storage (like 83-01-28/00).
Export Tool version must match the SVP firmware version.
Install each version of the Export Tool into separate directory named as firmware of your storage (just 6 numbers like in this example firmware 83-01-28) under root user:

```
# mkdir /opt/hds
# mkdir /opt/hds/83-01-28
# cd /opt/hds/83-01-28
# tar xvf export-tool.tar
# chmod 755 runUnix.sh runUnix.bat # note one of these files exists only
# chown -R xormon /opt/hds
```

Might work that higher Export Tool version works even with lower storage firmware like in that example (Export Tool 83-01-28 and storage firmware 73-03-57).
In this case you do not need to install older Export Tool, just make a symlink.

```
# cd /opt/hds/
# ls
  83-01-28
# ln -s 83-01-28 73-03-57
```

Test Export Tool 2

```
$ cd /opt/hds/<firmware level> # example /opt/hds/88-03-23
$ bash ./runUnix.sh show interval -ip <ip controller> -login <user> <password>
  Interval : 5 min
  show interval command success
```

Directory /opt/hds is optional, it is configurable in the storage properties

**The HDS Performance Monitor License must exist for each array and monitoring must be enabled.**
[Storage configuration example](https://xormon.com/hitachi-vsp-export_tool.php)
Java 11 is required by the Export Tool for new VSP 5500 boxes.
Using Java in Docker [docu](https://xormon.com/install-java-in-docker.php).

#### Allow monitoring of CU and WWN

Note this configuration option do not have to be in place on all modes or firmwares, you might ignore it if you do not find it on your storage.

- **CU**
  ![Hitachi CU menu](https://xormon.com/pics/storage/monitoring/vspg-CU-monitoring-menu.jpg)

  [![Hitachi CU selection](https://xormon.com/pics/storage/monitoring/vspg-CU-monitoring.jpg)](https://xormon.com/pics/storage/monitoring/vspg-CU-monitoring.jpg)
- **WWN**
  Note that monitoring apparently cannot be enabled when WWNs per Port exceeds the maximum of 32.
  In this case you will not have direct per host data but host data will be aggregated from attached volumes (it might mislead when volumes have attached more hosts).

  ![Hitachi WWN menu](https://xormon.com/pics/storage/monitoring/vspg-wwn-monitoring-menu.jpg)

  [![Hitachi WWN selection](https://xormon.com/pics/storage/monitoring/vspg-wwn-monitoring.jpg)](https://xormon.com/pics/storage/monitoring/vspg-wwn-monitoring.jpg)
- Set "Sample interval" to 5 minutes. XorMon will not work with anything longer like 10 or 15 minutes.
  ![Hitachi WWN](https://xormon.com/pics/Hitach-VSP-WWN-monitoring-set.jpg)

#### XorMon storage configuration

- Add storage into configuration from the UI:
  XorMon UI: Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Hitachi VSP-G ➡ REST API
  New storage devices do not have SVP, put **Node1** IP/hostname into SVP field.

  |  |
  | --- |
  | HDS VSP Storage monitoring |
- Run "Test" for configured storage device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI

### 3. Hitachi Configuration Manager, Export Tool

Hitachi Configuration Manager can be used as a replacement of Hitachi CCI, its configuration is much easier than CCI.
Either use direct storage REST API instead of CCI, which is not however available on older systems like the VSP G1000 or VSP G200/400 which have no REST API support.
Therefore its implemented Hitachi Configuration Manager support to enable REST API access even for these storage devices.

Configuration is easy, create an account on Hitachi Configuration Manager and put its hostname and user credentials into XorMon configuration.
You have to define also device id of the storage.
[Hitachi Configuration Manager](https://knowledge.hitachivantara.com/Documents/Management_Software/Configuration_Manager) is apparently free for Hitachi customers.

#### Prerequisities

- Open port to the HCP are 23450 (HTTP) or 23451 (HTTPS) from XorMon server
- It uses same user account which is used for Export Tool already created on the back-end storage

#### Configuration

Follow above chapters for setting up Export Tool and the storage

- Installation of Hitachi Export Tool
- Allow monitoring of CU and WWN

#### Get Device ID of the storage

To get the Device ID, run the following command:

```
curl -k -X GET https://<Ops_Center_IP>:23451/ConfigurationManager/v1/objects/storages
```

The command returns information about the connected storage systems.
Find the storageDeviceId value in the response. Use this value as the Device ID when adding the Hitachi device configuration.

For example:

```
{
  "data": [
    {
      "storageDeviceId": "900000001234",
      "model": "VSP G200",
      "serialNumber": 123456,
      "svpIp": "192.168.1.1"
    },
    {
      "storageDeviceId": "900000005678",
      "model": "VSP E1090H",
      "serialNumber": 567890,
      "ctl1Ip": "192.168.1.2",
      "ctl2Ip": "192.168.1.3",
      "targetCtl": "CTL1"
    }
  ]
}
```

If the response contains an empty data array ("data": []), no storage systems are registered in Configuration Manager. In this case, register the storage system first using the procedure described below.
Register a storage system in Configuration Manager
The following is a basic example for registering a storage system. The required parameters may differ depending on the storage model.

```
curl -k -u '<USERNAME>:<PASSWORD>' -H 'Accept: application/json' -H 'Content-Type: application/json' -X POST 'https://<OPS_CENTER_IP>:23451/ConfigurationManager/v1/objects/storages' -d '{"svpIp":"<SVP_IP>","serialNumber":<SERIAL_NUMBER>,"model":"<MODEL>","changeNotificationSetting":{"isNotifiable":true,"mappWebServerHttpsPort":443}}'
```

Replace the placeholders as follows:

- <USERNAME> / <PASSWORD>: Credentials for a Storage Administrator user account on the target storage system/SVP.
- <OPS\_CENTER\_IP>: IP address or hostname of the server running Hitachi Ops Center API Configuration Manager.
- <SVP\_IP>: Management IP address of the Service Processor (SVP) for the storage system.
- <SERIAL\_NUMBER>: Storage system serial number. Enter it as a numeric value, without quotation marks.
- <MODEL>: Exact storage model name, for example VSP G400, VSP F800, or VSP 5000.

The default MAPP Web Server HTTPS port is 443. If the SVP uses a different HTTPS port, replace the value of mappWebServerHttpsPort accordingly.
For full details and supported input parameters, please refer to the [Hitachi documentation](https://docs.hitachivantara.com/r/en-us/mk-99cfm000/latest/common-operations-in-the-rest-api/registering-a-storage-system).
Alternatively, you can register the storage using the Hitachi Ops Center Automator UI. Please see the [Hitachi documentation](https://community.hitachivantara.com/question/how-to-access-hitachi-configuration-manager-to-register-storage-devices) for more information.

#### XorMon storage configuration

- Add storage into configuration from the UI:
  XorMon UI: Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Hitachi VSP-G ➡ Hitachi Configuration Manager

  |  |
  | --- |
  | Hitachi Configuration Manager - Storage monitoring |

### 4. Hitachi Ops Center

This solution relies fully on Hitachi Ops Center APIs data. It does not need to install Hitachi Export Tool neither Hitachi CCI.
When switching between Direct and Ops Center, all historical data is preserved. Both methods collect the same performance and configuration metrics, so the transition is seamless.

#### Hitachi Ops Center Analyzer

Use this method to collect performance and configuration data through the Hitachi Ops Center REST APIs instead of the Export Tool.

#### Supported models

All Hitachi VSP models supported by Ops Center Analyzer (VSP G/F/E/H series, VSP 5000, VSP One Block, HUS-VM).

#### Prerequisites

- Hitachi Ops Center version 10.8 or later
- The following Ops Center components must be installed and configured:
  - Ops Center Common Services – authentication and SSO (port 443)
  - Ops Center Analyzer – performance data collection via RAID Agent (port 22016)
  - Ops Center Analyzer Probe server with RAID Agent – installed on a separate VM and collects data from the storage system
- The storage system must be registered and monitored in Ops Center Analyzer.
- Enable performance monitoring in Storage Navigator

#### Ops Center user account

Create an Ops Center user account and add it to the opscenter-users group. The account must have at least the Modify permission in Analyzer.

1. In OPS Center, create xormon user and add it to the opscenter-users group.

   |  |
   | --- |
   | [Hitachi monitoring - user](https://xormon.com/pics/storage-monitoring/Hitachi-Ops-Center-user.jpg) |
2. In Ops Center Analyzer, verify that the opscenter-users group has at least the Modify permission.

   |  |
   | --- |
   | [Hitachi monitoring - user role](https://xormon.com/pics/storage-monitoring/Hitachi-Ops-Center-user-role.jpg) |

The same credentials are used for the Configuration Manager API.

#### Network connectivity

Allow access from the XorMon host to the Ops Center server on the following ports:

| Port | Component | Purpose |
| --- | --- | --- |
| 443 | Common Services | Bearer token authentication |
| 22016 | Analyzer | Performance data (RAID Agent REST API) |
| 23451 | Configuration Manager | Configuration data (ports, LDEVs, pools) |

Note: If Configuration Manager is installed on a different host, allow access to port 23451 on that host instead.

#### Get Device ID of the storage

To get the Device ID, run the following command:

```
curl -k -X GET https://<Ops_Center_IP>:23451/ConfigurationManager/v1/objects/storages
```

The command returns information about the connected storage systems.
Find the storageDeviceId value in the response. Use this value as the Device ID when adding the Hitachi device configuration.

For example:

```
{
  "data": [
    {
      "storageDeviceId": "900000001234",
      "model": "VSP G200",
      "serialNumber": 123456,
      "svpIp": "192.168.1.1"
    },
    {
      "storageDeviceId": "900000005678",
      "model": "VSP E1090H",
      "serialNumber": 567890,
      "ctl1Ip": "192.168.1.2",
      "ctl2Ip": "192.168.1.3",
      "targetCtl": "CTL1"
    }
  ]
}
```

If the response contains an empty data array ("data": []), no storage systems are registered in Configuration Manager. In this case, register the storage system first using the procedure described below.
Register a storage system in Configuration Manager
The following is a basic example for registering a storage system. The required parameters may differ depending on the storage model.

```
curl -k -u '<USERNAME>:<PASSWORD>' -H 'Accept: application/json' -H 'Content-Type: application/json' -X POST 'https://<OPS_CENTER_IP>:23451/ConfigurationManager/v1/objects/storages' -d '{"svpIp":"<SVP_IP>","serialNumber":<SERIAL_NUMBER>,"model":"<MODEL>","changeNotificationSetting":{"isNotifiable":true,"mappWebServerHttpsPort":443}}'
```

Replace the placeholders as follows:

- <USERNAME> / <PASSWORD>: Credentials for a Storage Administrator user account on the target storage system/SVP.
- <OPS\_CENTER\_IP>: IP address or hostname of the server running Hitachi Ops Center API Configuration Manager.
- <SVP\_IP>: Management IP address of the Service Processor (SVP) for the storage system.
- <SERIAL\_NUMBER>: Storage system serial number. Enter it as a numeric value, without quotation marks.
- <MODEL>: Exact storage model name, for example VSP G400, VSP F800, or VSP 5000.

The default MAPP Web Server HTTPS port is 443. If the SVP uses a different HTTPS port, replace the value of mappWebServerHttpsPort accordingly.
For full details and supported input parameters, please refer to the [Hitachi documentation](https://docs.hitachivantara.com/r/en-us/mk-99cfm000/latest/common-operations-in-the-rest-api/registering-a-storage-system).
Alternatively, you can register the storage using the Hitachi Ops Center Automator UI. Please see the [Hitachi documentation](https://community.hitachivantara.com/question/how-to-access-hitachi-configuration-manager-to-register-storage-devices) for more information.

#### XorMon configuration

- Add device into configuration from the UI:
  Settings icon ➡ Device ➡ Storage ➡ New ➡ Vendor:device ➡ Hitachi ➡ Hitachi VSP

  |  |
  | --- |
  | Hitachi Ops Center monitoring |
- Run "Test" for configured device, it must show "OK"
- Wait about 1 hour, then reload the web browser, you should see it in XorMon UI
