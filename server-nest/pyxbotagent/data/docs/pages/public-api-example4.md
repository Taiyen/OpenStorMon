---
title: Public API Example4
source: https://xormon.com/public-api-example4.php
fetched: 2026-10-31
category: API
---

# Public API Example4

CMDB CSV HW tables export

This document describes how to fetch [CMDB](https://xormon.com/CMDB.php) data using the [public API](https://xormon.com/public-api.php).
Authentication is done via an apiKey header.

The process consists of three steps:

1. Get CMDB types
2. Get tables for a selected type
3. Export a selected table as CSV

Base URL: https://<xormon host>:8443 (or port 443, basically same port as the UI is)
Authentication: All requests require the following HTTP header: --header 'apiKey: <api-key>'
apiKey: <yourKey>

#### Step 1 – Get list of CMDB types

This endpoint returns all available CMDB types.
One of these types is required to retrieve the list of CMDB tables in the next step.

Request: GET /api/public/v1/cmdb/types

curl example:

```
curl --location 'https://<xormon host>:8443/api/public/v1/cmdb/types' \
  --header 'apiKey: yourKey'

Example response:
{
    "statusCode": 200,
    "data": [
        "storage",
        "san",
        "lan",
        "tape",
        "virtualization_proxmox",
        "virtualization_nutanix",
        "virtualization_linux",
        "virtualization_power",
        "virtualization_vmware",
        "virtualization_ovirt",
        "virtualization_xenserver",
        "virtualization_windows",
        "virtualization_solaris",
        "virtualization_oraclevm",
        "virtualization_cloudstack",
        "virtualization_mainframe",
        "virtualization_fusioncompute",
        "virtualization_as400",
        "cloud_azure",
        "cloud_aws",
        "cloud_gcloud",
        "cloud_ibmcloud",
        "cloud_skytap",
        "database_postgres",
        "database_db2",
        "database_oracledb",
        "database_sqlserver",
        "database_timescaledb",
        "database_mongodb",
        "container_docker",
        "container_kubernetes",
        "container_openshift",
        "container_tanzu",
        "backup_ibmtsm",
        "backup_netbackup",
        "backup_veeam",
        "backup_commvault",
        "serversp_didrac",
        "serversp_hpeilo",
        "serversp_lxclarity"
    ]
}
```

Selected CMDB type for next step: **storage**

#### Step 2 – Get CMDB tables for a specific type

This endpoint returns all CMDB tables available under the selected CMDB type.
One of these tables is required for exporting CMDB data.

Request: GET /api/public/v1/cmdb/tables/{cmdb\_type}

curl example (using "storage"):

```
curl --location 'https://<xormon host>:8443/api/public/v1/cmdb/tables/storage' \
  --header 'apiKey: yourKey'

Example response:
{
    "statusCode": 200,
    "data": [
        "HW",
        "Volume",
        "Snapshot"
    ]
}
```

Selected CMDB table for export: **HW**

#### Step 3 – Export CMDB table as CSV

This endpoint exports the selected CMDB table in CSV format.
The export contains raw/base values without any GUI transformations (for example, values are in bytes instead of GB).

Request: GET /api/public/v1/cmdb/table/{cmdb\_type}/{cmdb\_table}

curl example (storage + HW):

```
curl --location 'https://<xormon host>:8443/api/public/v1/cmdb/table/storage/HW' \
  --header 'apiKey: yourKey'

Optional: Save CSV directly to a file
curl --location 'https://<xormon host>:8443/api/public/v1/cmdb/table/storage/HW' \
  --header 'apiKey: yourKey' \
  --output storage_HW.csv
```

#### Summary

1. Fetch CMDB types: GET /api/public/v1/cmdb/types
2. Fetch CMDB tables for a type: GET /api/public/v1/cmdb/tables/storage
3. Export CMDB table as CSV: GET /api/public/v1/cmdb/table/storage/HW

#### List of all tables

To list your actual type,table and path combinations, run this script
For it it work you will need to change script variables to your url and working API key:
BASE\_URL="https://<xormon host>:8443/api/public/v1/cmdb"
API\_KEY="e69403787286d3a78002eeef995bf38f"

```
#!/bin/bash

BASE_URL="https://<xormon host>:8443/api/public/v1/cmdb"
API_KEY="e69403787286d3a78002eeef995bf38f"

OUTPUT_FILE="cmdb_tables.csv"

# Truncate output file
> "$OUTPUT_FILE"

# Get CMDB types
types=$(curl -k \
  --header "apiKey: $API_KEY" \
  "$BASE_URL/types" \
  | jq -r '.data[]')

for type in $types; do
  tables=$(curl -k \
    --header "apiKey: $API_KEY" \
    "$BASE_URL/tables/$type" \
    | jq -r '.data[]')

  for table in $tables; do
    echo "$type;$table;/api/public/v1/cmdb/table/$type/$table" >> "$OUTPUT_FILE"
  done
done
```

| Type | Table | Path |
| --- | --- | --- |
| storage | HW | /api/public/v1/cmdb/table/storage/HW |
| storage | Pool | /api/public/v1/cmdb/table/storage/Pool |
| storage | Volume | /api/public/v1/cmdb/table/storage/Volume |
| storage | Snapshot | /api/public/v1/cmdb/table/storage/Snapshot |
| storage | System | /api/public/v1/cmdb/table/storage/System |
| storage | Node | /api/public/v1/cmdb/table/storage/Node |
| storage | Drive | /api/public/v1/cmdb/table/storage/Drive |
| storage | Port | /api/public/v1/cmdb/table/storage/Port |
| san | Device | /api/public/v1/cmdb/table/san/Device |
| san | SAN | /api/public/v1/cmdb/table/san/SAN |
| san | Port | /api/public/v1/cmdb/table/san/Port |
| lan | Device | /api/public/v1/cmdb/table/lan/Device |
| lan | LAN | /api/public/v1/cmdb/table/lan/LAN |
| lan | Port | /api/public/v1/cmdb/table/lan/Port |
| lan | VLAN | /api/public/v1/cmdb/table/lan/VLAN |
| lan | configuration | /api/public/v1/cmdb/table/lan/configuration |
| lan | Port | /api/public/v1/cmdb/table/lan/Port |
| lan | channel | /api/public/v1/cmdb/table/lan/channel |
| tape | Device | /api/public/v1/cmdb/table/tape/Device |
| tape | Logical | /api/public/v1/cmdb/table/tape/Logical |
| tape | Library | /api/public/v1/cmdb/table/tape/Library |
| tape | Drive | /api/public/v1/cmdb/table/tape/Drive |
| tape | Robotic | /api/public/v1/cmdb/table/tape/Robotic |
| tape | Accessors | /api/public/v1/cmdb/table/tape/Accessors |
| tape | Event | /api/public/v1/cmdb/table/tape/Event |
| tape | Frame | /api/public/v1/cmdb/table/tape/Frame |
| tape | I/O | /api/public/v1/cmdb/table/tape/I/O |
| tape | Station | /api/public/v1/cmdb/table/tape/Station |
| tape | Power | /api/public/v1/cmdb/table/tape/Power |
| tape | Supply | /api/public/v1/cmdb/table/tape/Supply |
| tape | Ethernet | /api/public/v1/cmdb/table/tape/Ethernet |
| tape | Port | /api/public/v1/cmdb/table/tape/Port |
| tape | FC | /api/public/v1/cmdb/table/tape/FC |
| tape | Port | /api/public/v1/cmdb/table/tape/Port |
| tape | Library | /api/public/v1/cmdb/table/tape/Library |
| tape | Tower | /api/public/v1/cmdb/table/tape/Tower |
| tape | Blade | /api/public/v1/cmdb/table/tape/Blade |
| tape | Magazine | /api/public/v1/cmdb/table/tape/Magazine |
| tape | Robot | /api/public/v1/cmdb/table/tape/Robot |
| tape | Slot | /api/public/v1/cmdb/table/tape/Slot |
| virtualization\_proxmox | VM | /api/public/v1/cmdb/table/virtualization\_proxmox/VM |
| virtualization\_proxmox | LXC | /api/public/v1/cmdb/table/virtualization\_proxmox/LXC |
| virtualization\_proxmox | Node | /api/public/v1/cmdb/table/virtualization\_proxmox/Node |
| virtualization\_proxmox | Storage | /api/public/v1/cmdb/table/virtualization\_proxmox/Storage |
| virtualization\_nutanix | Cluster | /api/public/v1/cmdb/table/virtualization\_nutanix/Cluster |
| virtualization\_nutanix | Host | /api/public/v1/cmdb/table/virtualization\_nutanix/Host |
| virtualization\_nutanix | VM | /api/public/v1/cmdb/table/virtualization\_nutanix/VM |
| virtualization\_nutanix | Disk | /api/public/v1/cmdb/table/virtualization\_nutanix/Disk |
| virtualization\_nutanix | Virtual | /api/public/v1/cmdb/table/virtualization\_nutanix/Virtual |
| virtualization\_nutanix | disk | /api/public/v1/cmdb/table/virtualization\_nutanix/disk |
| virtualization\_nutanix | Storage | /api/public/v1/cmdb/table/virtualization\_nutanix/Storage |
| virtualization\_nutanix | pool | /api/public/v1/cmdb/table/virtualization\_nutanix/pool |
| virtualization\_nutanix | Storage | /api/public/v1/cmdb/table/virtualization\_nutanix/Storage |
| virtualization\_nutanix | container | /api/public/v1/cmdb/table/virtualization\_nutanix/container |
| virtualization\_linux | Server | /api/public/v1/cmdb/table/virtualization\_linux/Server |
| virtualization\_linux | LAN | /api/public/v1/cmdb/table/virtualization\_linux/LAN |
| virtualization\_linux | interface | /api/public/v1/cmdb/table/virtualization\_linux/interface |
| virtualization\_linux | SAN | /api/public/v1/cmdb/table/virtualization\_linux/SAN |
| virtualization\_linux | interface | /api/public/v1/cmdb/table/virtualization\_linux/interface |
| virtualization\_power | Server | /api/public/v1/cmdb/table/virtualization\_power/Server |
| virtualization\_power | LPAR | /api/public/v1/cmdb/table/virtualization\_power/LPAR |
| virtualization\_power | Shared | /api/public/v1/cmdb/table/virtualization\_power/Shared |
| virtualization\_power | CPU | /api/public/v1/cmdb/table/virtualization\_power/CPU |
| virtualization\_power | Pool | /api/public/v1/cmdb/table/virtualization\_power/Pool |
| virtualization\_power | Virtual | /api/public/v1/cmdb/table/virtualization\_power/Virtual |
| virtualization\_power | Network | /api/public/v1/cmdb/table/virtualization\_power/Network |
| virtualization\_power | vSwitch | /api/public/v1/cmdb/table/virtualization\_power/vSwitch |
| virtualization\_power | NPIV | /api/public/v1/cmdb/table/virtualization\_power/NPIV |
| virtualization\_power | Physical | /api/public/v1/cmdb/table/virtualization\_power/Physical |
| virtualization\_power | Volume | /api/public/v1/cmdb/table/virtualization\_power/Volume |
| virtualization\_power | SEA | /api/public/v1/cmdb/table/virtualization\_power/SEA |
| virtualization\_power | Trunk | /api/public/v1/cmdb/table/virtualization\_power/Trunk |
| virtualization\_power | Backing | /api/public/v1/cmdb/table/virtualization\_power/Backing |
| virtualization\_power | SEA | /api/public/v1/cmdb/table/virtualization\_power/SEA |
| virtualization\_power | Link | /api/public/v1/cmdb/table/virtualization\_power/Link |
| virtualization\_power | Aggregation | /api/public/v1/cmdb/table/virtualization\_power/Aggregation |
| virtualization\_power | Free | /api/public/v1/cmdb/table/virtualization\_power/Free |
| virtualization\_power | Link | /api/public/v1/cmdb/table/virtualization\_power/Link |
| virtualization\_power | Aggregation | /api/public/v1/cmdb/table/virtualization\_power/Aggregation |
| virtualization\_power | Pool | /api/public/v1/cmdb/table/virtualization\_power/Pool |
| virtualization\_power | CMC | /api/public/v1/cmdb/table/virtualization\_power/CMC |
| virtualization\_power | Server | /api/public/v1/cmdb/table/virtualization\_power/Server |
| virtualization\_power | Client | /api/public/v1/cmdb/table/virtualization\_power/Client |
| virtualization\_power | Network | /api/public/v1/cmdb/table/virtualization\_power/Network |
| virtualization\_power | Adapter | /api/public/v1/cmdb/table/virtualization\_power/Adapter |
| virtualization\_power | vSCSI | /api/public/v1/cmdb/table/virtualization\_power/vSCSI |
| virtualization\_power | IO | /api/public/v1/cmdb/table/virtualization\_power/IO |
| virtualization\_power | slot | /api/public/v1/cmdb/table/virtualization\_power/slot |
| virtualization\_power | IO | /api/public/v1/cmdb/table/virtualization\_power/IO |
| virtualization\_power | Bus | /api/public/v1/cmdb/table/virtualization\_power/Bus |
| virtualization\_power | Profile | /api/public/v1/cmdb/table/virtualization\_power/Profile |
| virtualization\_power | IO | /api/public/v1/cmdb/table/virtualization\_power/IO |
| virtualization\_power | slot | /api/public/v1/cmdb/table/virtualization\_power/slot |
| virtualization\_vmware | VM | /api/public/v1/cmdb/table/virtualization\_vmware/VM |
| virtualization\_vmware | FibreChannel | /api/public/v1/cmdb/table/virtualization\_vmware/FibreChannel |
| virtualization\_vmware | Datastore | /api/public/v1/cmdb/table/virtualization\_vmware/Datastore |
| virtualization\_vmware | VM | /api/public/v1/cmdb/table/virtualization\_vmware/VM |
| virtualization\_vmware | vCenter | /api/public/v1/cmdb/table/virtualization\_vmware/vCenter |
| virtualization\_vmware | Datastore | /api/public/v1/cmdb/table/virtualization\_vmware/Datastore |
| virtualization\_vmware | ESXi | /api/public/v1/cmdb/table/virtualization\_vmware/ESXi |
| virtualization\_vmware | Cluster | /api/public/v1/cmdb/table/virtualization\_vmware/Cluster |
| virtualization\_vmware | Resource | /api/public/v1/cmdb/table/virtualization\_vmware/Resource |
| virtualization\_vmware | pool | /api/public/v1/cmdb/table/virtualization\_vmware/pool |
| virtualization\_ovirt | Host | /api/public/v1/cmdb/table/virtualization\_ovirt/Host |
| virtualization\_ovirt | VM | /api/public/v1/cmdb/table/virtualization\_ovirt/VM |
| virtualization\_ovirt | Disk | /api/public/v1/cmdb/table/virtualization\_ovirt/Disk |
| virtualization\_ovirt | Storage | /api/public/v1/cmdb/table/virtualization\_ovirt/Storage |
| virtualization\_ovirt | domain | /api/public/v1/cmdb/table/virtualization\_ovirt/domain |
| virtualization\_windows | Server | /api/public/v1/cmdb/table/virtualization\_windows/Server |
| virtualization\_windows | VM | /api/public/v1/cmdb/table/virtualization\_windows/VM |
| virtualization\_windows | Disk | /api/public/v1/cmdb/table/virtualization\_windows/Disk |
| virtualization\_windows | Cluster | /api/public/v1/cmdb/table/virtualization\_windows/Cluster |
| cloud\_azure | Azure | /api/public/v1/cmdb/table/cloud\_azure/Azure |
| cloud\_azure | Virtual | /api/public/v1/cmdb/table/cloud\_azure/Virtual |
| cloud\_azure | Machine | /api/public/v1/cmdb/table/cloud\_azure/Machine |
| cloud\_azure | Azure | /api/public/v1/cmdb/table/cloud\_azure/Azure |
| cloud\_azure | Storage | /api/public/v1/cmdb/table/cloud\_azure/Storage |
| cloud\_azure | Account | /api/public/v1/cmdb/table/cloud\_azure/Account |
| cloud\_aws | Elastic | /api/public/v1/cmdb/table/cloud\_aws/Elastic |
| cloud\_aws | Compute | /api/public/v1/cmdb/table/cloud\_aws/Compute |
| cloud\_aws | Cloud | /api/public/v1/cmdb/table/cloud\_aws/Cloud |
| cloud\_aws | Elastic | /api/public/v1/cmdb/table/cloud\_aws/Elastic |
| cloud\_aws | Block | /api/public/v1/cmdb/table/cloud\_aws/Block |
| cloud\_aws | Store | /api/public/v1/cmdb/table/cloud\_aws/Store |
| cloud\_aws | Lambda | /api/public/v1/cmdb/table/cloud\_aws/Lambda |
| cloud\_aws | API | /api/public/v1/cmdb/table/cloud\_aws/API |
| cloud\_aws | Gateway | /api/public/v1/cmdb/table/cloud\_aws/Gateway |
| cloud\_gcloud | Cloud | /api/public/v1/cmdb/table/cloud\_gcloud/Cloud |
| cloud\_gcloud | Compute | /api/public/v1/cmdb/table/cloud\_gcloud/Compute |
| database\_postgres | Cluster | /api/public/v1/cmdb/table/database\_postgres/Cluster |
| database\_oracledb | DB | /api/public/v1/cmdb/table/database\_oracledb/DB |
| database\_oracledb | folder | /api/public/v1/cmdb/table/database\_oracledb/folder |
| container\_kubernetes | Pod | /api/public/v1/cmdb/table/container\_kubernetes/Pod |
| container\_openshift | Node | /api/public/v1/cmdb/table/container\_openshift/Node |
| container\_openshift | Pod | /api/public/v1/cmdb/table/container\_openshift/Pod |
| backup\_ibmtsm | Device | /api/public/v1/cmdb/table/backup\_ibmtsm/Device |
| backup\_netbackup | Device | /api/public/v1/cmdb/table/backup\_netbackup/Device |
| backup\_veeam | Device | /api/public/v1/cmdb/table/backup\_veeam/Device |
| backup\_commvault | Device | /api/public/v1/cmdb/table/backup\_commvault/Device |
| backup\_commvault | Disk | /api/public/v1/cmdb/table/backup\_commvault/Disk |
| backup\_commvault | Storage | /api/public/v1/cmdb/table/backup\_commvault/Storage |
| backup\_commvault | Cloud | /api/public/v1/cmdb/table/backup\_commvault/Cloud |
| backup\_commvault | Storage | /api/public/v1/cmdb/table/backup\_commvault/Storage |
| backup\_commvault | HyperScale | /api/public/v1/cmdb/table/backup\_commvault/HyperScale |
| backup\_commvault | Storage | /api/public/v1/cmdb/table/backup\_commvault/Storage |
| backup\_commvault | Local | /api/public/v1/cmdb/table/backup\_commvault/Local |
| backup\_commvault | Storage | /api/public/v1/cmdb/table/backup\_commvault/Storage |
| backup\_commvault | Library | /api/public/v1/cmdb/table/backup\_commvault/Library |
| backup\_commvault | VM | /api/public/v1/cmdb/table/backup\_commvault/VM |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | SQL | /api/public/v1/cmdb/table/backup\_commvault/SQL |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Oracle | /api/public/v1/cmdb/table/backup\_commvault/Oracle |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | File | /api/public/v1/cmdb/table/backup\_commvault/File |
| backup\_commvault | System | /api/public/v1/cmdb/table/backup\_commvault/System |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Exchange | /api/public/v1/cmdb/table/backup\_commvault/Exchange |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | MySQL | /api/public/v1/cmdb/table/backup\_commvault/MySQL |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | PostgreSQL | /api/public/v1/cmdb/table/backup\_commvault/PostgreSQL |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | SAP | /api/public/v1/cmdb/table/backup\_commvault/SAP |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Microsoft | /api/public/v1/cmdb/table/backup\_commvault/Microsoft |
| backup\_commvault | 365 | /api/public/v1/cmdb/table/backup\_commvault/365 |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Hyper-V | /api/public/v1/cmdb/table/backup\_commvault/Hyper-V |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | SharePoint | /api/public/v1/cmdb/table/backup\_commvault/SharePoint |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Other | /api/public/v1/cmdb/table/backup\_commvault/Other |
| backup\_commvault | Backup | /api/public/v1/cmdb/table/backup\_commvault/Backup |
| backup\_commvault | Job | /api/public/v1/cmdb/table/backup\_commvault/Job |
| backup\_commvault | Timeline | /api/public/v1/cmdb/table/backup\_commvault/Timeline |
| serversp\_didrac | Device | /api/public/v1/cmdb/table/serversp\_didrac/Device |
| serversp\_didrac | System | /api/public/v1/cmdb/table/serversp\_didrac/System |
| serversp\_didrac | Manager | /api/public/v1/cmdb/table/serversp\_didrac/Manager |
| serversp\_didrac | Chassis | /api/public/v1/cmdb/table/serversp\_didrac/Chassis |
| serversp\_didrac | Power | /api/public/v1/cmdb/table/serversp\_didrac/Power |
| serversp\_didrac | Supply | /api/public/v1/cmdb/table/serversp\_didrac/Supply |
| serversp\_hpeilo | Device | /api/public/v1/cmdb/table/serversp\_hpeilo/Device |
| serversp\_hpeilo | System | /api/public/v1/cmdb/table/serversp\_hpeilo/System |
| serversp\_hpeilo | Manager | /api/public/v1/cmdb/table/serversp\_hpeilo/Manager |
| serversp\_hpeilo | Chassis | /api/public/v1/cmdb/table/serversp\_hpeilo/Chassis |
| serversp\_hpeilo | Power | /api/public/v1/cmdb/table/serversp\_hpeilo/Power |
| serversp\_hpeilo | Supply | /api/public/v1/cmdb/table/serversp\_hpeilo/Supply |
