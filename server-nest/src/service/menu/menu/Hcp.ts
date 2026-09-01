import { BOX_TYPE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { StorCapacityPage, StorConfigurationPage, StorHealthstatusPage, StorSubsystemItemsFolder } from "./Stor";
import { CapacityTableColumn, Page, Tab, TextBox } from "@xormon/common/pageResponse.dto";
import { HealthStatus } from "./HealthStatus";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

import { CapacityTable } from "./CapacityTable";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Table, ITableColumn } from "./Table";
import { URL } from './URL';
import { CapacityTableBuilder } from "./CapacityTableBuilder";

export class HcpConfigurationPage extends StorConfigurationPage {

  async getPage() {
    const page = await super.getPage();
    page.tabs = [page.tabs[0]]; // Keep only main configuration tab. Remove volume.

    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'nodes',
      }
    });

    const nodeTable = new Table();
    const nodeKeys = ['Number', 'IP address', 'Management IP', 'IPv6 address', 'Management IPv6', 'Date time', 'Boot time', 'Hardware type', 'Model', 'SAN status'] as const;
    nodeKeys.forEach(value => {
      nodeTable.addHeader({ value });
    });

    if (itemProperties) {
      for (const items of itemProperties) {
        const data = (JSON.parse(items.property_value));
        if (data.length) {
          for (const row of data) {
            const rowData: ITableColumn[] = [];
            nodeKeys.forEach((prop, order) => {
              rowData.push({ order, value: row[prop] });
            });

            nodeTable.addRow(rowData);
          }
        }
      }
    }

    this.page = new Page(page.title, [{
      ...page.tabs[0],
      content: [
        ...page.tabs[0].content,
        makeHeader("Node"),
        nodeTable.generateBox()
      ]
    }]);

    return this.page;
  }
}

export class HcpHealthstatusPage extends StorHealthstatusPage {
  async getPage() {
    const hs = new HealthStatus().setAcl(this.request);
    const healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
    const title = 'Health Status';
    const itemPropertiesHs = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'hs',
      }
    });

    const hsDetailTable = new Table();
    if (itemPropertiesHs) {
      const hsDetailKeys = ['Pool Status', 'Components Status', 'Irreparable Objects Present', 'Unavailable Objects Present'] as const;
      for (const items of itemPropertiesHs) {
        const data: Record<typeof hsDetailKeys[number], string> = (JSON.parse(items.property_value));

        const row: ITableColumn[] = [];
        hsDetailKeys.forEach(key => {
          hsDetailTable.addHeader({ value: key });
          row.push({ order: 0, value: data[key] });
        });

        hsDetailTable.addRow(row);
      }
    }

    const buildHsTable = async <T extends string>(keys: readonly T[], propertyName: string): Promise<Table> => {
      const table = new Table();
      keys.forEach(value => table.addHeader({ value }));

      const itemProperties = await this.itemPropertiesRepository.find({
        where: { item_id: this.itemId, property_name: propertyName }
      });

      if (itemProperties) {
        for (const items of itemProperties) {
          const data: Record<T, string>[] = JSON.parse(items.property_value);
          if (data.length) {
            for (const row of data) {
              const tableRow: ITableColumn[] = [];
              keys.forEach((key, order) => tableRow.push({ order, value: row[key] }));
              table.addRow(tableRow);
            }
          }
        }
      }

      return table;
    };

    const nodeHsTable = await buildHsTable(
      ['Label', 'Status', 'NIC Failure', 'NIC Degraded', 'SAN Status', 'Volume Status'] as const,
      'node_hs'
    );

    const volumeHsTable = await buildHsTable(
      ['Label', 'Node', 'Status'] as const,
      'volume_hs'
    );

    //
    // SNMP walk for events doesn`t retrieve data. Those OIDs are probably obtainable by SNMP trap which is not supported in NG.
    //

    // custom table alerts

    // const alertsTable = new Table()
    //   .addHeader({ value: 'Date' })
    //   .addHeader({ value: 'Level' })
    //   .addHeader({ value: 'Description' });

    // const itemPropertiesAlert = await this.itemPropertiesRepository.find({
    //   where: {
    //     item_id: this.itemId,
    //     property_name: 'alerts',
    //   }
    // });

    // if (itemPropertiesAlert) {
    //   for (const items of itemPropertiesAlert) {
    //     const data: Record<'timestamp' | 'severity' | 'description', string>[] = (JSON.parse(items.property_value));
    //     if (data.length) {
    //       for (const row of data) {
    //         alertsTable.addRow([
    //           { order: 0, value: row.timestamp },
    //           { order: 1, value: row.severity },
    //           { order: 2, value: row.description },
    //         ]);
    //       }
    //     } else {
    //       alertsTable.addRow([
    //         { order: 0, value: '-' },
    //         { order: 1, value: '-' },
    //         { order: 2, value: '-' },
    //       ]);
    //     }
    //   }
    // }

    const tabs: Tab[] = [{
      title,
      content: [
        await healthStatus,
        makeHeader("Detail"),
        hsDetailTable.generatePivotBox(),
        makeHeader("Node"),
        nodeHsTable.generateBox(),
        makeHeader("Volume"),
        volumeHsTable.generateBox(),
        {
          type: BOX_TYPE.TextBox,
          text: "Only volumes containing object data are present."
        } as TextBox,
      ],
    }];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

function makeHeader(text): TextBox {
  return {
    type: BOX_TYPE.TextBox,
    styleClass: TEXT_STYLE_CLASS.h2,
    text
  };
}

export class HcpCapacityPage extends StorCapacityPage {

  async getPage() {
    const tabs: Tab[] = [];

    const subsystems: [subsystem: string, tabTitle: string, metrics: CapMetrics, parentSub?: string][] = [
      ['node', 'Node', {
        total: 'capacity_total',
        used: 'capacity_used',
        free: 'capacity_free',
      }],
      ['volume', 'Volume', {
        total: 'capacity_total',
        used: 'capacity_used',
        free: 'capacity_free',
      }, 'node'],
      ['tenant', 'Tenant', {
        total: 'hard_quota',
        used: 'size',
        free: 'capacity_free',
      }],
      ['namespace', 'Namespace', {
        total: 'hard_quota',
        used: 'size',
        free: 'capacity_free',
      }, 'tenant'],
    ];

    for (const [subsystem, tabTitle, metrics, parentSub] of subsystems) {
      let items: ObjectItemWithParent[] = [];

      if (parentSub) {
        const parents = await this.objectItemsRepository.find({
          where: {
            subsystem: parentSub,
            parents: {
              parent: this.itemId
            }
          }
        });

        for (const parent of parents) {
          const children = await this.objectItemsRepository.find({
            where: {
              subsystem,
              parents: {
                parent: parent.item_id
              }
            }
          });

          children.forEach(child => {
            items.push({ ...child, parent })
          });
        }
      } else {
        items = await this.objectItemsRepository.find({
          where: {
            subsystem,
            parents: {
              parent: this.itemId
            }
          }
        });
      }

      tabs.push({
        title: tabTitle,
        content: await new CapacityTableBuilder(`hcp-${subsystem}`, subsystem, this.request)
          .setItemLabel(tabTitle)
          .addItems(items.map(it => it.item_id))
          .addMetric(metrics.total, "Total")
          .addMetric(metrics.used, "Used")
          .addMetric(metrics.free, "Free")
          .addUsed({ total: metrics.total, used: metrics.used })
          .addTotal()
          .addPrediction(true, metrics.used, metrics.total)
          .addUrl()
          .generateContentWithPredictions(),
      });
    };

    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}

type ObjectItemWithParent = ObjectItem & { parent?: ObjectItem };
type CapMetrics = Record<'total' | 'used' | 'free', string>;
