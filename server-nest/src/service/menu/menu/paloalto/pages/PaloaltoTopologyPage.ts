import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Page, TopologyRequestBox } from '@dto/pageResponse.dto';
import { LanSimplePage } from '../../Lan';
import { Table } from '../../Table';
import { PaloaltoTopologyBuilder } from '../../topology/builders/PaloaltoTopologyBuilder';

export class PaloaltoTopologyPage extends LanSimplePage {
  async getPage(): Promise<Page> {
    const rows = await PaloaltoTopologyBuilder.buildConnectionRowsForDevice(this.itemId, this.request);
    const table = new Table()
      .addHeader({ value: 'Source' })
      .addHeader({ value: 'Source Type' })
      .addHeader({ value: 'Source Status' })
      .addHeader({ value: 'Relationship' })
      .addHeader({ value: 'Target' })
      .addHeader({ value: 'Target Type' })
      .addHeader({ value: 'Target Status' });
    const statusLabel = (status?: string): string => {
      if (!status) return '--';
      if (status === 'ok') return 'UP';
      if (status === 'error') return 'DOWN';
      if (status === 'warning') return 'WARN';
      return status.toUpperCase();
    };
    for (const row of rows) {
      table.addRow([
        { order: 0, value: row.source.label, url: row.source.url },
        { order: 1, value: row.source.type },
        { order: 2, value: statusLabel(row.source.status) },
        { order: 3, value: row.relation },
        { order: 4, value: row.target.label, url: row.target.url },
        { order: 5, value: row.target.type },
        { order: 6, value: statusLabel(row.target.status) },
      ]);
    }
    table.sortByIndex(0);
    table.setStretch();

    this.page = new Page('Topology', [
      {
        title: 'Topology',
        tabId: 'paloalto-topology-graph',
        content: [
          {
            type: BOX_TYPE.TopologyRequestBox,
            topologies: [
              {
                label: 'Palo Alto',
                type: HwTypeKey.PALOALTO,
                hw_type: HwTypeKey.PALOALTO,
                item_id: this.itemId,
              },
            ],
          } as TopologyRequestBox,
        ],
      },
      {
        title: 'Table',
        tabId: 'paloalto-topology-table',
        content: [table.generateBox()],
      },
    ]);
    return this.page;
  }
}
