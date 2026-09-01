import { Page, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { StorConfigurationPage } from "./Stor";
import { BOX_TYPE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Table } from "./Table";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { URL } from './URL';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';

function makeHeader(text): TextBox {
  return {
    type: BOX_TYPE.TextBox,
    styleClass: TEXT_STYLE_CLASS.h2,
    text
  };
}

export class ScalityringConfigurationPage extends StorConfigurationPage {
  async getPage() {
    const page = await super.getPage();
    page.tabs = [page.tabs[0]]; // Keep only main configuration tab. Remove volume.

    const items = await this.objectItemsRepository.find({
      where: {
          hw_type: HwTypeKey.SCALITYRING,
          subsystem: 'server',
          parents: {
              parent: this.itemId
          },

      },
      relations: {
          parents: true
      }
    })

    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'conf',
      }
    });

    let servers = [];
    const serverLabels = {};

    for (let item of items) {
        // console.log(item);
        servers = [...servers, item['item_id']];
        serverLabels[item['item_id']] = item['label'];
    }

    const deviceTable = new Table()
      .addHeader({ value: 'Model' })
      .addHeader({ value: 'IP address' })

    const ringTable = new Table()
      .addHeader({ value: 'Ring' })
      .addHeader({ value: 'Type' })
      .addHeader({ value: 'State' })
      .addHeader({ value: 'Number of nodes' })
      .addHeader({ value: 'Number of objects' })
      .addHeader({ value: 'Unique number of objects' })


    const serverTable = new Table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'IP Address' })
      .addHeader({ value: 'Roles' })
      .addHeader({ value: 'Rings' })
      .addHeader({ value: 'Zone' })
      .addHeader({ value: 'Scality Version' })
      .addHeader({ value: 'CPU Count' })
      .addHeader({ value: 'CPU Model' })
      .addHeader({ value: 'RAM', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })      
      .addHeader({ value: 'Server Type' })

    const diskTable = new Table()
      .addHeader({ value: 'Disk' })
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'FSID' })
      .addHeader({ value: 'Rings' })
      .addHeader({ value: 'Total', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024})
      .addHeader({ value: 'Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Free', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Stored', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Inodes' })
      .addHeader({ value: 'State' })



    type ConfigurationData = {
      device: Record< 'model' | 'ip_address', string>[],
      ring: Record< 'label' | 'hash_id' | 'unique_number_of_objects' | 'type' | 'state' | 'number_of_objects' | 'number_of_nodes' , string>[],
      disk: Record< 'label' | 'server_id' | 'server_label' | 'fsid' | 'rings' | 'diskspace_total' | 'diskspace_used' | 'diskspace_available' | 'diskspace_stored' | 'number_inodes' | 'state', string>[],
      server: Record< 'label' | 'hash_id' | 'ip_address' | 'roles' | 'rings' | 'zone' | 'scality_version' | 'cpu_count' | 'cpu_model' | 'ram' | 'server_type', string>[]
    };

    if (itemProperties) {
      for (const items of itemProperties) {
        const data: ConfigurationData = (JSON.parse(items.property_value));

        if (data.device) {
          for (const row of data.device) {
            deviceTable.addRow([
              { order: 0, value: row.model },
              { order: 1, value: row.ip_address },
            ]);
          }
        } else {
          deviceTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
          ]);
        }

        if (data.ring) {
          for (const row of data.ring) {
            ringTable.addRow([
              { order: 0, value: row.label, url: URL.generate(HwTypeKey.SCALITYRING, 'pool', row.hash_id) },
              { order: 1, value: row.type },
              { order: 2, value: row.state },
              { order: 3, value: row.number_of_nodes },
              { order: 4, value: row.number_of_objects },
              { order: 5, value: row.unique_number_of_objects },
            ]);
          }
        } else {
          ringTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
            { order: 4, value: '-' },
            { order: 5, value: '-' },
          ]);
        }

        if (data.server) {
          for (const row of data.server) {
            serverTable.addRow([
              { order: 0, value: row.label, url: URL.generate(HwTypeKey.SCALITYRING, 'server', row.hash_id) },
              { order: 1, value: row.ip_address },
              { order: 2, value: row.roles },
              { order: 3, value: row.rings },
              { order: 4, value: row.zone },
              { order: 5, value: row.scality_version },
              { order: 6, value: row.cpu_count },
              { order: 7, value: row.cpu_model },
              { order: 8, value: row.ram },
              { order: 9, value: row.server_type },
            ]);
          }
        } else {
          serverTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
            { order: 4, value: '-' },
            { order: 5, value: '-' },
            { order: 6, value: '-' },
            { order: 7, value: '-' },
            { order: 8, value: '-' },
            { order: 9, value: '-' }
          ]);
        }

        if (data.disk) {
          for (const row of data.disk) {
            diskTable.addRow([
              { order: 0, value: row.label, },
              { order: 1, value: row.server_label, url: URL.generate(HwTypeKey.SCALITYRING, 'server', row.server_id) },
              { order: 2, value: row.fsid },
              { order: 3, value: row.rings },
              { order: 4, value: row.diskspace_total },
              { order: 5, value: row.diskspace_used },
              { order: 6, value: row.diskspace_available },
              { order: 7, value: row.diskspace_stored },
              { order: 8, value: row.number_inodes ? row.number_inodes : '-' },
              { order: 9, value: row.state },
            ]);
          }
        } else {
          diskTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
            { order: 4, value: '-' },
            { order: 5, value: '-' },
            { order: 6, value: '-' },
            { order: 7, value: '-' },
            { order: 8, value: '-' },
            { order: 9, value: '-' },
          ]);
        }
      }
    }

    this.page = new Page(page.title, [{
      ...page.tabs[0],
      content: [
        deviceTable.generatePivotBox(),
        makeHeader('Rings'),
        ringTable.generateBox(),
        makeHeader('Servers'),
        serverTable.generateBox(),
        makeHeader('Disks'),
        diskTable.generateBox(),
      ]
    }]);

    return this.page;

  }
}
