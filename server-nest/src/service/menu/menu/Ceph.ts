import { Page, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { StorConfigurationPage } from "./Stor";
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { Table } from "./Table";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { URL } from './URL';

function makeHeader(text): TextBox {
  return {
    type: BOX_TYPE.TextBox,
    styleClass: TEXT_STYLE_CLASS.h2,
    text
  };
}

export class CephConfigurationPage extends StorConfigurationPage {
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  async getPage() {
    const page = await super.getPage();
    page.tabs = [page.tabs[0]]; // Keep only main configuration tab. Remove volume.


    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'conf',
      }
    });
    // custom table pool conf
    const poolTable = new Table()
      .addHeader({ value: 'Pool' })
      .addHeader({ value: 'Active PGs' })
      .addHeader({ value: 'Unclean PGs' })
      .addHeader({ value: 'Inactive PGs' });

    // custom table ods status
    const osdTable = new Table()
      .addHeader({ value: 'Deamon' })
      .addHeader({ value: 'Hostname' })
      .addHeader({ value: 'Version' })
      .addHeader({ value: 'Back Iface' })
      .addHeader({ value: 'Front Iface' })
      .addHeader({ value: 'Cluster address' })
      .addHeader({ value: 'Public address' })
      .addHeader({ value: 'Device class' })
      .addHeader({ value: 'Objectstore' })

    // custom table mon status
    const monTable = new Table()
      .addHeader({ value: 'Deamon' })
      .addHeader({ value: 'Hostname' })
      .addHeader({ value: 'Version' })
      .addHeader({ value: 'Public address' })
      .addHeader({ value: 'Rank' })

    const rgwTable = new Table()
      .addHeader({ value: 'Deamon' })
      .addHeader({ value: 'Hostname' })
      .addHeader({ value: 'Version' })

    const mgrTable = new Table()
      .addHeader({ value: 'Deamon' })
      .addHeader({ value: 'Hostname' })
      .addHeader({ value: 'Version' })


    type ConfigurationData = {
      pool: Record<'item_id' | 'name' | 'active_pgs' | 'unclean' | 'inactive', string>[],
      osd: Record<'item_id' | 'ceph_daemon' | 'ceph_version' | 'back_iface' | 'front_iface' | 'hostname' | 'objectstore' | 'public_addr' | "cluster_addr" | "device_class", string>[],
      mon: Record<'item_id' | 'ceph_daemon' | 'ceph_version' | 'hostname' | 'public_addr' | 'rank', string>[],
      rgw: Record<'item_id' | 'ceph_daemon' | 'ceph_version' | 'hostname', string>[],
      mgr: Record<'item_id' | 'ceph_daemon' | 'ceph_version' | 'hostname', string>[],
    };

    if (itemProperties) {
      for (const items of itemProperties) {
        const data: ConfigurationData = (JSON.parse(items.property_value));

        if (data.pool) {
          for (const row of data.pool) {
            poolTable.addRow([
              {
                order: 0, value: row.name,
                ...(row.item_id ? { url: URL.generate('ceph', 'pool', row.item_id) } : {}),
              },
              { order: 1, value: row.active_pgs },
              { order: 2, value: row.unclean },
              { order: 3, value: row.inactive },
            ]);
          }
        } else {
          poolTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
          ]);
        }

        if (data.osd) {
          for (const row of data.osd) {
            osdTable.addRow([
              {
                order: 0, value: row.ceph_daemon,
                ...(row.item_id ? { url: URL.generate('ceph', 'osd', row.item_id) } : {}),
              },
              { order: 1, value: row.hostname },
              { order: 2, value: row.ceph_version },
              { order: 3, value: row.back_iface },
              { order: 4, value: row.front_iface },
              { order: 5, value: row.cluster_addr },
              { order: 6, value: row.public_addr },
              { order: 7, value: row.device_class },
              { order: 8, value: row.objectstore },
            ]);
          }
        } else {
          osdTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
            { order: 4, value: '-' },
            { order: 5, value: '-' },
            { order: 6, value: '-' },
            { order: 7, value: '-' },
            { order: 8, value: '-' }
          ]);
        }

        if (data.mon) {
          for (const row of data.mon) {
            monTable.addRow([
              {
                order: 0, value: row.ceph_daemon,
                ...(row.item_id ? { url: URL.generate('ceph', 'rocksdb', row.item_id) } : {}),
              },
              { order: 1, value: row.hostname },
              { order: 2, value: row.ceph_version },
              { order: 3, value: row.public_addr },
              { order: 4, value: row.rank },

            ]);
          }
        } else {
          monTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
            { order: 4, value: '-' }
          ]);
        }

        if (data.rgw) {
          for (const row of data.rgw) {
            rgwTable.addRow([
              {
                order: 0, value: row.ceph_daemon,
                ...(row.item_id ? { url: URL.generate('ceph', 'rgw', row.item_id) } : {}),
              },
              { order: 1, value: row.hostname },
              { order: 2, value: row.ceph_version }

            ]);
          }
        } else {
          rgwTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' }
          ]);
        }

        if (data.mgr) {
          for (const row of data.mgr) {
            mgrTable.addRow([
              {
                order: 0, value: row.ceph_daemon,
                ...(row.item_id ? { url: URL.generate('ceph', 'mgr', row.item_id) } : {}),
              },
              { order: 1, value: row.hostname },
              { order: 2, value: row.ceph_version }

            ]);
          }
        } else {
          mgrTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' }
          ]);
        }
      }
    }

    this.page = new Page(page.title, [{
      ...page.tabs[0],
      content: [
        poolTable.generateBox(),
        makeHeader('OSD'),
        osdTable.generateBox(),
        makeHeader('MON'),
        monTable.generateBox(),
        makeHeader('RGW'),
        rgwTable.generateBox(),
        makeHeader('MGR'),
        mgrTable.generateBox(),
      ]
    }]);

    return this.page;
  }
}
