import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { Status } from '@xormon/common/healthStatus.dto';
import { BOX_TYPE, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Page, PortHealthStatusBox, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { LanHealthstatusPage, LanSimplePage } from '../Lan';
import { FortigateSummaryStatusTable } from './FortigateSummaryStatusTable';
import { propsMap } from './FortigateSummarySupport';
import { Table } from '../Table';
import { URL } from '../URL';

type HsSubItem = {
  category: string;
  key: string;
  label: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  reason: string;
  value?: number;
};

type HsRow = {
  item: ObjectItem;
  hs: HsSubItem;
};

export class FortigateHealthstatusPage extends LanSimplePage {
  public readonly objectItemsRepository = getDataSource().getRepository(ObjectItem);
  public readonly itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getPage() {
    const tabs: Tab[] = [];
    const rowsByCategory = await this.loadHealthRowsByCategory();
    const categoryOrder: { key: string; label: string; }[] = [
      { key: 'system', label: 'System' },
      { key: 'sessions', label: 'Sessions' },
      { key: 'ha', label: 'HA' },
      { key: 'vpn', label: 'VPN' },
      { key: 'sdwan', label: 'SD-WAN' },
      { key: 'linkmonitor', label: 'Link' },
      { key: 'sensors', label: 'Sensors' },
      { key: 'fortiap', label: 'FortiAP' },
      { key: 'interfaces', label: 'Interfaces Detail' },
    ];

    let categoryTabsAdded = 0;
    for (const category of categoryOrder) {
      const rows = rowsByCategory.get(category.key) || [];
      if (!rows.length) continue;
      tabs.push({
        title: category.label,
        content: [this.buildCategoryTable(rows)],
      });
      categoryTabsAdded++;
    }

    if (categoryTabsAdded === 0) {
      const connectivity = await FortigateSummaryStatusTable.build(
        this.itemId,
        this.request,
        this.group_id,
      );
      tabs.push({
        title: 'Connectivity',
        content: connectivity,
      });
    }

    const lanPage = await new LanHealthstatusPage(this.itemId, this.request, this.group_id).getPage();
    for (const tab of lanPage.tabs) {
      if (tab.title !== 'Details') {
        continue;
      }
      const portBox = tab.content.find(c => c.type === BOX_TYPE.PortHealthStatusBox) as PortHealthStatusBox | undefined;
      if (portBox) {
        if (portBox.hwTypes?.length) {
          tabs.push({
            title: 'Interfaces',
            content: [portBox],
          });
        }
      }
    }

    this.page = new Page('Health Status', tabs);
    return this.page;
  }

  private async loadHealthRowsByCategory(): Promise<Map<string, HsRow[]>> {
    const map = new Map<string, HsRow[]>();
    const device = await this.objectItemsRepository.findOne({
      where: { item_id: this.itemId, hw_type: HwTypeKey.FORTIGATE, subsystem: 'device' },
      relations: { properties: true },
    });
    if (!device) return map;

    const rels = await this.itemRelationsRepository.find({
      relations: { _child: { properties: true } },
      where: {
        parent: this.itemId,
        _child: { hw_type: HwTypeKey.FORTIGATE },
      },
    });
    const candidates: ObjectItem[] = [device, ...rels.map(r => r._child).filter(Boolean)];
    for (const item of candidates) {
      const subStates = this.parseSubStates(item);
      for (const hs of subStates) {
        if (!map.has(hs.category)) {
          map.set(hs.category, []);
        }
        map.get(hs.category).push({ item, hs });
      }
    }
    return map;
  }

  private parseSubStates(item: ObjectItem): HsSubItem[] {
    const props = propsMap(item.properties);
    const raw = props.items;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as HsSubItem[];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(i => i && i.category && i.label && i.status);
    } catch {
      return [];
    }
  }

  private mapStatus(status: HsSubItem['status']): Status {
    if (status === 'error') return STATUS.CRITICAL;
    if (status === 'warning') return STATUS.WARNING;
    if (status === 'unknown') return STATUS.UNKNOWN;
    return STATUS.OK;
  }

  private buildCategoryTable(rows: HsRow[]) {
    const url = new URL();
    const table = new Table()
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Item' })
      .addHeader({ value: 'Check' })
      .addHeader({ value: 'State' })
      .addHeader({ value: 'Detail' })
      .addHeader({ value: 'Value' });

    const order = { error: 0, warning: 1, unknown: 2, ok: 3 };
    rows.sort((a, b) => {
      const s = order[a.hs.status] - order[b.hs.status];
      if (s !== 0) return s;
      const ic = a.item.label.localeCompare(b.item.label, undefined, { numeric: true, sensitivity: 'base' });
      if (ic !== 0) return ic;
      return a.hs.label.localeCompare(b.hs.label, undefined, { numeric: true, sensitivity: 'base' });
    });

    for (const row of rows) {
      const bgStatus = this.mapStatus(row.hs.status);
      // mgmt/internal interfaces carry no detail page; the CMDB-derived
      // `graph_traffic` flag is set to '0' on those interface items by
      // InterfaceProcessor. Suppress the link for them; non-interface rows
      // (device, vpntunnel, sensor, ...) have no such property and keep theirs.
      const itemProps = propsMap(row.item.properties);
      const itemUrl = itemProps.graph_traffic === '0'
        ? undefined
        : url.generateFromObject(row.item, undefined, this.group_id);
      table.addRow([
        { order: 0, value: bgStatus, bgStatus },
        { order: 1, value: row.item.label, url: itemUrl },
        { order: 2, value: row.hs.label },
        { order: 3, value: row.hs.status.toUpperCase() },
        { order: 4, value: row.hs.reason || ' ' },
        { order: 5, value: this.formatValue(row.hs.value) },
      ]);
    }
    table.setStretch();
    return table.generateBox();
  }

  private formatValue(value: number | undefined): string {
    if (value == null) return ' ';
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
  }
}
