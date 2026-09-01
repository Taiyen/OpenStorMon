import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Page, SummaryBox, SyncGraphBox, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { LanSimplePage } from '../Lan';
import { Summary } from '../Summary';
import { FortigateSummaryWanTable } from './FortigateSummaryWanTable';
import { FortigateSummaryFabricSection } from './FortigateSummaryFabricSection';
import { isFortigateGraphTrafficPort, propsMap } from './FortigateSummarySupport';

export class FortigateDevicesummaryPage extends LanSimplePage {
  async getPage() {
    const tabs: Tab[] = [];
    const summaryTab = await new Summary(this.itemId, this.request).gen();

    if (summaryTab) {
      const summaryBox = summaryTab.content.find(c => c.type === BOX_TYPE.SummaryBox) as SummaryBox | undefined;
      if (summaryBox) {
        await this.postProcessSummaryBox(summaryBox);
        const fabricSection = await FortigateSummaryFabricSection.build(this.itemId, this.group_id);
        if (fabricSection) {
          FortigateSummaryFabricSection.insertInto(summaryBox, fabricSection);
        }
        const wanBoxes = await FortigateSummaryWanTable.build(this.itemId);
        const insertIdx = this.findInsertIndex(summaryBox.content);
        summaryBox.content.splice(insertIdx, 0, ...wanBoxes);
      }
      tabs.push(summaryTab);
    }

    this.page = new Page('Summary', tabs);
    return this.page;
  }

  private findInsertIndex(content: SummaryBox['content']): number {
    const graphIdx = content.findIndex(c => c.type === BOX_TYPE.SyncGraphBox);
    return graphIdx >= 0 ? graphIdx + 1 : content.length;
  }

  private async postProcessSummaryBox(summaryBox: SummaryBox): Promise<void> {
    const device = await getDataSource().getRepository(ObjectItem).findOne({
      where: { item_id: this.itemId },
      relations: { properties: true },
    });
    const props = propsMap(device?.properties);

    summaryBox.content = summaryBox.content.filter(box => {
      if (box.type !== BOX_TYPE.TableHeaderGroupBox) {
        return true;
      }
      const label = ((box as { label?: string }).label || '').toLowerCase();
      return label !== 'interfaces' && label !== 'interface';
    });

    const syncBox = summaryBox.content.find(c => c.type === BOX_TYPE.SyncGraphBox) as SyncGraphBox | undefined;
    if (!syncBox) {
      return;
    }

    const hasSslVpn = ['yes', 'true', '1'].includes((props.has_ssl_vpn || '').toLowerCase());
    if (!hasSslVpn) {
      syncBox.graphs = syncBox.graphs.filter(g => g.graphLabel !== 'SSL VPN users');
    }

    const wanGraph = syncBox.graphs.find(g => g.graphLabel === 'WAN Data [b]');
    if (!wanGraph?.uuids?.length) {
      return;
    }

    const relations = await getDataSource().getRepository(ItemRelation).find({
      relations: { _child: { properties: true } },
      where: {
        parent: this.itemId,
        _child: { hw_type: HwTypeKey.FORTIGATE, subsystem: 'physical' },
      },
    });

    const wanIds = new Set(
      relations
        .map(r => r._child)
        .filter((item): item is ObjectItem => Boolean(item && isFortigateGraphTrafficPort(item)))
        .map(item => item.item_id),
    );

    wanGraph.uuids = wanGraph.uuids.filter(id => wanIds.has(id));
    if (!wanGraph.uuids.length) {
      syncBox.graphs = syncBox.graphs.filter(g => g !== wanGraph);
    }
  }
}
