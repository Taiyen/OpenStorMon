import { MenuFolder, MenuItem, MenuLink } from "@dto/menuResponse.dto";
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab, TableBox, TextBox } from '@dto/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@entity/itemRelation.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { StorDeviceFolder, StorHealthstatusPage, StorRootFolder, StorCapacityPage } from "./Stor";
import { PerformanceTable } from "./PerformanceTable";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import * as Menu from './Menu';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";
import { CapacityTable } from "./CapacityTable";
import { HealthStatus } from "./HealthStatus";
import { StorConfigurationPage } from "./Stor";
import { ConfigurationTable } from "./ConfigurationTable";
import { Storage } from '@xormon/service/metrics/class/Storage';
import { In } from "typeorm";
import { ITableColumn, Table } from "./Table";
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { URL } from './URL';
import { User } from '@xormon/service/users/User';
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";

const HWTYPE = HwTypeKey.NETAPP;

function convertArrayToObject(arr) {
  return arr.reduce((acc, curr) => {
    if (curr.property_name) { // Check if property_name exists
      acc[curr.property_name] = curr.property_value;
    }
    return acc;
  }, {});
}

interface ItemWithProperties {
  [item_id: string]: {
    [property_name: string]: string;
  };
}

export class NetappConfigurationPage extends StorConfigurationPage {
    async getPage(): Promise<Page> {

      const page = await super.getPage();

      let volumes = await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        },
        where: {
          hw_type: HWTYPE,
          subsystem: 'volume',
          parents: {
            _parent: [{
              subsystem: In(['device', 'pool', 'node']),
              parents: this.itemId ? {
                parent: this.itemId
              } : undefined
            }, {
              item_id: this.itemId ?? undefined
            }]
          }
        },
        order: {
          label: 'ASC'
        }
      })

      // ACL filter
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const volumesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), volumes.map(volume => volume.item_id));

        volumes = volumes.filter(volume => volumesIds.includes(volume.item_id));
      }

      const lastVolValues = await new MetricsWrapper(['capacity_total', 'capacity_used', 'capacity_free'], volumes.map(item => item.item_id)).getLastValuesFromTable();

      let volumeTable = new Table()
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Aggregate' })
      .addHeader({ value: 'Capacity Total', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Free', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Snapshot Reserve', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Snapshot Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Mount Path' });

      for (const volume of volumes) {
        let parent_pool = volume.parents.find((item) => item._parent.subsystem === 'pool');
        // let hosts = lun.parents.filter((item) => item._parent.subsystem === 'host');
        // let itemProperties_serial = await this.itemPropertiesRepository.findOne({ where: { item_id: volume.item_id, property_name: 'serial' } });
        let itemProperties_snapReserve = await this.itemPropertiesRepository.findOne({ where: { item_id: volume.item_id, property_name: 'snap_reserved_size' } });
        let itemProperties_snapUsed = await this.itemPropertiesRepository.findOne({ where: { item_id: volume.item_id, property_name: 'snap_used_size' } });
        let itemProperties_mountPath = await this.itemPropertiesRepository.findOne({ where: { item_id: volume.item_id, property_name: 'junction_path' } });
        // console.log(itemProperties_mountPath);

        volumeTable.addRow([
          { order: 0, value: volume.label, url: URL.generate(volume.hw_type, 'volume', volume.item_id) },
          {
            order: 1,
            value: parent_pool ? parent_pool._parent.label : ' ',
            url: parent_pool ? URL.generate(parent_pool._parent.hw_type, 'pool', parent_pool._parent.item_id) : undefined,
          },
          { order: 2, value: lastVolValues[volume.item_id] ? lastVolValues[volume.item_id]['capacity_total'] : null },
          { order: 3, value: lastVolValues[volume.item_id] ? lastVolValues[volume.item_id]['capacity_used'] : null },
          { order: 4, value: lastVolValues[volume.item_id] ? lastVolValues[volume.item_id]['capacity_free'] : null },
          { order: 5, value: itemProperties_snapReserve ? Number(itemProperties_snapReserve.property_value) : null },
          { order: 6, value: itemProperties_snapUsed ? Number(itemProperties_snapUsed.property_value) : null },
          { order: 7, value: itemProperties_mountPath ? itemProperties_mountPath.property_value : null },
          // { order: 7, value: hosts.length >= 1 ? hosts.map(host => host._parent.label).toString() : ' ' },
          // { order: 8, value: lun.mappings.length >= 1 ? lun.mappings.map(mapping => mapping.wwn).toString() : ' ' },
        ]);
      }

      volumeTable.sortByIndex(0, false, true);
      volumeTable.setBoxExport("storage-volumes");

      page.tabs.push({
        title: 'Volume',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "Volume"
        } as TextBox,
        volumeTable.generateBox()
        ],
      });

      let luns = await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        },
        where: {
          hw_type: HWTYPE,
          subsystem: 'lun',
          parents: {
            _parent: [{
              subsystem: In(['device', 'volume', 'node', 'host']),
              parents: this.itemId ? {
                parent: this.itemId
              } : undefined
            }, {
              item_id: this.itemId ?? undefined
            }]
          }
        },
        order: {
          label: 'ASC'
        }
      })

      // ACL filter
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const lunsIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), luns.map(lun => lun.item_id));

        luns = luns.filter(lun => lunsIds.includes(lun.item_id));
      }

      //const lastValues = await new Metrics('capacity_total', volumes.map(item => item.item_id)).getLastValueFromTable();
      let lastValues = await new MetricsWrapper(['capacity_total', 'capacity_used', 'capacity_free'], luns.map(item => item.item_id)).getLastValuesFromTable();

      let lunTable = new Table()
      .addHeader({ value: 'LUN' })
      .addHeader({ value: 'Serial Number' })
      .addHeader({ value: 'ID' })
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Capacity Total', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Free', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 });
      //.addHeader({ value: 'Host' });

      for (const lun of luns) {
        let parent_node = lun.parents.find((item) => item._parent.subsystem === 'node');
        let parent_volume = lun.parents.find((item) => item._parent.subsystem === 'volume');
        // let hosts = lun.parents.filter((item) => item._parent.subsystem === 'host');
        let itemProperties_serial = await this.itemPropertiesRepository.findOne({ where: { item_id: lun.item_id, property_name: 'serial' } });
        let itemProperties_lun_id = await this.itemPropertiesRepository.findOne({ where: { item_id: lun.item_id, property_name: 'lun_id' } });
        // console.log(itemProperties_serial);

        lunTable.addRow([
          { order: 0, value: lun.label, url: URL.generate(lun.hw_type, 'lun', lun.item_id) },
          { order: 1, value: itemProperties_serial ? itemProperties_serial.property_value : ' ' },
          { order: 2, value: itemProperties_lun_id ? itemProperties_lun_id.property_value : ' ' },
          {
            order: 3,
            value: parent_node ? parent_node._parent.label : ' ',
            url: parent_node ? URL.generate(parent_node._parent.hw_type, 'node', parent_node._parent.item_id) : undefined,
          },
          {
            order: 4,
            value: parent_volume ? parent_volume._parent.label : ' ',
            url: parent_volume ? URL.generate(parent_volume._parent.hw_type, 'volume', parent_volume._parent.item_id) : undefined,
          },
          { order: 5, value: lastValues[lun.item_id] ? lastValues[lun.item_id]['capacity_total'] : null },
          { order: 6, value: lastValues[lun.item_id] ? lastValues[lun.item_id]['capacity_used'] : null },
          { order: 7, value: lastValues[lun.item_id] ? lastValues[lun.item_id]['capacity_free'] : null },
          // { order: 7, value: hosts.length >= 1 ? hosts.map(host => host._parent.label).toString() : ' ' },
          // { order: 8, value: lun.mappings.length >= 1 ? lun.mappings.map(mapping => mapping.wwn).toString() : ' ' },
        ]);
      }

      lunTable.sortByIndex(0, false, true);
      lunTable.setBoxExport("storage-luns");

      page.tabs.push({
        title: 'LUN',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "LUN"
        } as TextBox,
        lunTable.generateBox()
        ],
      });

      let qtrees = await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        },
        where: {
          hw_type: HWTYPE,
          subsystem: 'qtree',
          parents: {
            _parent: [{
              subsystem: In(['device', 'volume', 'svm', 'node']),
              parents: this.itemId ? {
                parent: this.itemId
              } : undefined
            }, {
              item_id: this.itemId ?? undefined
            }]
          }
        },
        order: {
          label: 'ASC'
        }
      })

      // ACL filter
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const qtreeIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), qtrees.map(qtree => qtree.item_id));

        qtrees = qtrees.filter(qtree => qtreeIds.includes(qtree.item_id));
      }

      //const lastValues = await new Metrics('capacity_total', volumes.map(item => item.item_id)).getLastValueFromTable();
      lastValues = await new MetricsWrapper(['capacity_total', 'capacity_used', 'capacity_used_percent'], qtrees.map(item => item.item_id)).getLastValuesFromTable();

      let qtreeTable = new Table()
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'SVM' })
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Mount Path' })
      .addHeader({ value: 'Hard Quota', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Used %', unit: UNIT.percent, number: true, decimal: 0 });
      //.addHeader({ value: 'Host' });

      for (const qtree of qtrees) {
        let parent_volume = qtree.parents.find((item) => item._parent.subsystem === 'volume');
        // let hosts = lun.parents.filter((item) => item._parent.subsystem === 'host');
        let itemProperties_svm = await this.itemPropertiesRepository.findOne({ where: { item_id: qtree.item_id, property_name: 'svm_name' } });
        let itemProperties_svm_uuid = await this.itemPropertiesRepository.findOne({ where: { item_id: qtree.item_id, property_name: 'svm_uuid' } });
        let itemProperties_path = await this.itemPropertiesRepository.findOne({ where: { item_id: qtree.item_id, property_name: 'mount_path' } });
        // console.log(itemProperties_serial);

        qtreeTable.addRow([
          { order: 0, value: qtree.label, url: URL.generate(qtree.hw_type, 'qtree', qtree.item_id) },
          {
            order: 1,
            value: itemProperties_svm ? itemProperties_svm.property_value : ' ',
            url: itemProperties_svm_uuid ? URL.generate(qtree.hw_type, 'svm', itemProperties_svm_uuid.property_value) : undefined,
          },
          {
            order: 2,
            value: parent_volume ? parent_volume._parent.label : ' ',
            url: parent_volume ? URL.generate(parent_volume._parent.hw_type, 'volume', parent_volume._parent.item_id) : undefined,
          },
          { order: 3, value: itemProperties_path ? itemProperties_path.property_value : ' ' },
          { order: 4, value: lastValues[qtree.item_id] ? lastValues[qtree.item_id]['capacity_total'] : null },
          { order: 5, value: lastValues[qtree.item_id] ? lastValues[qtree.item_id]['capacity_used'] : null },
          { order: 6, value: lastValues[qtree.item_id] ? lastValues[qtree.item_id]['capacity_used_percent'] : null },
          // { order: 7, value: hosts.length >= 1 ? hosts.map(host => host._parent.label).toString() : ' ' },
          // { order: 8, value: lun.mappings.length >= 1 ? lun.mappings.map(mapping => mapping.wwn).toString() : ' ' },
        ]);
      }

      qtreeTable.sortByIndex(0, false, true);
      qtreeTable.setBoxExport("storage-qtrees");

      page.tabs.push({
        title: 'Qtree',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "Qtree"
        } as TextBox,
        qtreeTable.generateBox()
        ],
      });

      // Autogenerated from configuration in Storage.ts
      // await this.addSubsystemTab(HwTypeKey.NETAPP, page, 'snapshot', ['source_volume', 'logical_capacity_total','physical_capacity_used','start_time'], 'Snapshot', 'Name');

      const Deviceitems: string[] = [];
      let itemPropertiesObj: ItemWithProperties = {};
      let snapmirrors = (await this.objectItemsRepository.find({ where: { subsystem: 'snapmirror' } }));
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const snapmirrorIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), snapmirrors.map(snapmirror => snapmirror.item_id));
        snapmirrors = snapmirrors.filter(snapmirrors => snapmirrorIds.includes(snapmirrors.item_id));
      }
      const snapmirrorItemIds = snapmirrors.map(item => item.item_id);
      let itemPropertiesSnapmirror = await this.itemPropertiesRepository.find({ where: { item_id: In(snapmirrorItemIds) }, relations: { _item: { parents: { _parent: true } } } });
      for (const itemProperty of itemPropertiesSnapmirror) {
        if (itemPropertiesObj[itemProperty.item_id]) {
          itemPropertiesObj[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
        } else {
          itemPropertiesObj[itemProperty.item_id] = {
            [itemProperty.property_name]: itemProperty.property_value,
          };
        }
        if (itemProperty._item?.parents?.length) {
          const parentLabel = itemProperty._item.parents[0]._parent?.label;
          const parentId = itemProperty._item.parents[0]._parent?.item_id;
          const hwType = itemProperty._item.parents[0]._parent?.hw_type;
          if (parentLabel) {
            itemPropertiesObj[itemProperty.item_id]['device'] = parentLabel;
          }
          if (parentId) {
            itemPropertiesObj[itemProperty.item_id]['device_uid'] = parentId;
            if (!Deviceitems.includes(parentId)) {
              Deviceitems.push(parentId);
            }
          }
          if (hwType) {
            itemPropertiesObj[itemProperty.item_id]['hw_type'] = hwType;
          }
        }
      }
      let snapmirrorTable = new Table()
        .addHeader({ value: 'Storage' })
        .addHeader({ value: 'Source' })
        .addHeader({ value: 'Destination' })
        .addHeader({ value: 'Exported Snapshot' })
        .addHeader({ value: 'State' })
        .addHeader({ value: 'Transferred Bytes' })
        .addHeader({ value: 'Transfer Time', unit: UNIT.second, number: true, decimal: 0 })
        .addHeader({ value: 'Lag', unit: UNIT.second, number: true, decimal: 0 });
      for (const key in itemPropertiesObj) {
        snapmirrorTable.addRow([
          { order: 1, value: itemPropertiesObj[key]?.['device'] ?? ' ', url: itemPropertiesObj[key]?.['device'] ? URL.generate(itemPropertiesObj[key]?.['hw_type'], 'device', itemPropertiesObj[key]?.['device_uid']) : undefined },
          { order: 2, value: itemPropertiesObj[key]?.['source_path'] ?? ' ' },
          { order: 3, value: itemPropertiesObj[key]?.['destination_path'] ?? ' ' },
          { order: 4, value: itemPropertiesObj[key]?.['snapshot'] ?? ' ' },
          { order: 5, value: itemPropertiesObj[key]?.['state'] ?? ' ' },
          { order: 6, value: itemPropertiesObj[key]?.['bytes_transferred'] ?? ' ' },
          { order: 7, value: itemPropertiesObj[key]?.['transfer_duration'] ?? ' ' },
          { order: 8, value: itemPropertiesObj[key]?.['lag_time'] ?? ' ' },
        ]);
      }
      page.tabs.push({
        title: 'Snapmirror',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "Snapmirror"
        } as TextBox,
        snapmirrorTable.generateBox()
        ],
      });

      let itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'cifs_shares' } });
      let cifsSharesTable = new Table()
        .addHeader({ value: 'Name' })
        .addHeader({ value: 'SVM' })
        .addHeader({ value: 'Volume' })
        .addHeader({ value: 'Path' });
      if (itemProperties) {
         for (const items of itemProperties) {
           const data = (JSON.parse(items.property_value));
           //console.log(data);
           for (const row of data) {
             cifsSharesTable.addRow([
               { order: 1, value: row.name ?? ' ' },
               {
                 order: 2,
                 value: row.svm_name ?? ' ',
                 url:  row.svm_uuid ? URL.generate('netapp', 'svm', row.svm_uuid) : undefined,
               },
               {
                 order: 3,
                 value: row.volume_name ?? ' ',
                 url:  row.volume_uuid ? URL.generate('netapp', 'volume', row.volume_uuid) : undefined,
               },
               { order: 4, value: row.path ?? ' ' },
             ]);
           }
         }
      }
      page.tabs.push({
        title: 'CIFS Shares',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "CIFS Shares"
        } as TextBox,
        cifsSharesTable.generateBox()
        ],
      });

      itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'cifs_sessions' } });
      let cifsSessionsTable = new Table()
        .addHeader({ value: 'Protocol' })
        .addHeader({ value: 'Client IP' })
        .addHeader({ value: 'User' })
        .addHeader({ value: 'Open Shares' })
        .addHeader({ value: 'Open Files' })
        .addHeader({ value: 'Connected time', unit: UNIT.second, number: true, decimal: 0 })
        .addHeader({ value: 'Idle time', unit: UNIT.second, number: true, decimal: 0 });
      if (itemProperties) {
         for (const items of itemProperties) {
           const data = (JSON.parse(items.property_value));
           //console.log(data);
           for (const row of data) {
             cifsSessionsTable.addRow([
               { order: 1, value: row.protocol ?? ' ' },
               { order: 2, value: row.client_ip ?? ' ' },
               { order: 3, value: row.user ?? ' ' },
               { order: 4, value: row.open_shares ?? ' ' },
               { order: 5, value: row.open_files ?? ' ' },
               { order: 6, value: row.connected_duration ?? ' ' },
               { order: 7, value: row.idle_duration ?? ' ' },
             ]);
           }
         }
      }
      page.tabs.push({
        title: 'CIFS Sessions',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "CIFS Sessions"
        } as TextBox,
        cifsSessionsTable.generateBox()
        ],
      });

      itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'nfs_sessions' } });
      let nfsSessionsTable = new Table()
        .addHeader({ value: 'SVM' })
        .addHeader({ value: 'Volume' })
        .addHeader({ value: 'Protocol' })
        .addHeader({ value: 'Client IP' })
        .addHeader({ value: 'Export policy' })
        .addHeader({ value: 'Idle time', unit: UNIT.second, number: true, decimal: 0 });
      if (itemProperties) {
         for (const items of itemProperties) {
           const data = (JSON.parse(items.property_value));
           //console.log(data);
           for (const row of data) {
             nfsSessionsTable.addRow([
               {
                 order: 1,
                 value: row.svm_name ?? ' ',
                 url:  row.svm_uuid ? URL.generate('netapp', 'svm', row.svm_uuid) : undefined,
               },
               {
                 order: 2,
                 value: row.volume_name ?? ' ',
                 url:  row.volume_uuid ? URL.generate('netapp', 'volume', row.volume_uuid) : undefined,
               },
               { order: 3, value: row.protocol ?? ' ' },
               { order: 4, value: row.client_ip ?? ' ' },
               { order: 5, value: row.export_policy ?? ' ' },
               { order: 6, value: row.idle_duration ?? ' ' },
             ]);
           }
         }
      }
      page.tabs.push({
        title: 'NFS Sessions',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "NFS Sessions"
        } as TextBox,
        nfsSessionsTable.generateBox()
        ],
      });

      itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'nfs_export_policies' } });
      let nfsExPoliciesTable = new Table()
        .addHeader({ value: 'SVM' })
        .addHeader({ value: 'Name' })
        .addHeader({ value: 'Protocols' })
        .addHeader({ value: 'Clients' });
      if (itemProperties) {
         for (const items of itemProperties) {
           const data = (JSON.parse(items.property_value));
           //console.log(data);
           for (const row of data) {
             nfsExPoliciesTable.addRow([
               {
                 order: 1,
                 value: row.svm_name ?? ' ',
                 url:  row.svm_uuid ? URL.generate('netapp', 'svm', row.svm_uuid) : undefined,
               },
               { order: 2, value: row.name ?? ' ' },
               { order: 3, value: row.protocols ?? ' ' },
               { order: 4, value: row.clients ?? ' ' },
             ]);
           }
         }
      }
      page.tabs.push({
        title: 'NFS Export Policies',
        content: [{
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "NFS Export Policies"
        } as TextBox,
        nfsExPoliciesTable.generateBox()
        ],
      });

      const tabsOrder = ['Configuration', 'Volume', 'LUN', 'Qtree', 'Snapshot', 'Snapmirror', 'CIFS Shares', 'CIFS Sessions', 'NFS Sessions', 'NFS Export Policies'];

      page.tabs.sort((a, b) => {
        return tabsOrder.indexOf(a.title) - tabsOrder.indexOf(b.title);
      });


      return page;
    }
}

export class NetappHealthstatusPage extends StorHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];
        const hs = new HealthStatus().setAcl(this.request);
        const healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        }

        let eventTable = new Table()
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Time', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Index' })
            .addHeader({ value: 'Node' })
            .addHeader({ value: 'Event Type' })
            // .addHeader({ value: 'Event Code' })
            .addHeader({ value: 'Message' })
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.events) {
                    for (const row of data.events) {
                        eventTable.addRow([
                            { order: 0, value: row.level },
                            { order: 1, value: row.time },
                            { order: 2, value: row.id },
                            { order: 3, value: row.node },
                            { order: 4, value: row.type },
               //             { order: 5, value: row.code },
                            { order: 5, value: row.message },
                        ]);
                    }
                }
                else {
                    eventTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        eventTable.sortByIndex(1);

        tabs.push({
            title: 'Health Status',
            content: [
                await healthStatus,
                eventsText,
                eventTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

