import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';
import { TABLE_STYLE_CLASS } from '@const/pageResponse.constants';
import { Page, Tab } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { LanSimplePage } from '../Lan';
import { Table } from '../Table';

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

/**
 * Per-device F5 BIG-IP Health Status page, modeled on FortigateHealthstatusPage:
 * one tab per category - `system` (device CPU / memory / HA sync, DeviceProcessor),
 * the load balancing objects (`virtualserver`, `pool`, `poolmember`, `node`,
 * `virtualaddress` - availability / monitor state from their processors) and
 * `interfaces` (port / trunk link, error rate, trunk members, VLAN tagged
 * interfaces). Each item's checks are read from its own JSON-serialized `items`
 * config property (written via BaseProcessor.hsEntryWithItems()).
 */
export class F5loadbalancerHealthstatusPage extends LanSimplePage {
  public readonly objectItemsRepository = getDataSource().getRepository(ObjectItem);
  public readonly itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getPage() {
    const tabs: Tab[] = [];
    const rowsByCategory = await this.loadHealthRowsByCategory();
    // Same order as the device menu: system, load balancing objects, network.
    const categoryOrder: { key: string; label: string }[] = [
      { key: 'system', label: 'System' },
      { key: 'virtualserver', label: 'Virtual Server' },
      { key: 'pool', label: 'Pool' },
      { key: 'poolmember', label: 'Pool Member' },
      { key: 'node', label: 'Node' },
      { key: 'virtualaddress', label: 'Virtual Address' },
      { key: 'interfaces', label: 'Interfaces' },
    ];

    for (const category of categoryOrder) {
      const rows = rowsByCategory.get(category.key) || [];
      if (!rows.length) continue;
      tabs.push({
        title: category.label,
        content: [this.buildCategoryTable(rows)],
      });
    }

    this.page = new Page('Health Status', tabs);
    return this.page;
  }

  private async loadHealthRowsByCategory(): Promise<Map<string, HsRow[]>> {
    const map = new Map<string, HsRow[]>();
    const device = await this.objectItemsRepository.findOne({
      where: { item_id: this.itemId, hw_type: HwTypeKey.F5LOADBALANCER, subsystem: 'device' },
      relations: { properties: true },
    });
    if (!device) return map;

    const rels = await this.itemRelationsRepository.find({
      relations: { _child: { properties: true } },
      where: {
        parent: this.itemId,
        _child: { hw_type: HwTypeKey.F5LOADBALANCER },
      },
    });
    const candidates: ObjectItem[] = [device, ...rels.map(r => r._child).filter(Boolean)];
    for (const item of candidates) {
      const subStates = this.parseSubStates(item);
      for (const hs of subStates) {
        if (!map.has(hs.category)) map.set(hs.category, []);
        map.get(hs.category).push({ item, hs });
      }
    }
    return map;
  }

  private parseSubStates(item: ObjectItem): HsSubItem[] {
    const raw = (item.properties || []).find(p => p.property_name === 'items')?.property_value;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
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
    const table = new Table()
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Item' })
      .addHeader({ value: 'Check' })
      .addHeader({ value: 'State' })
      .addHeader({ value: 'Detail' });

    const order = { error: 0, warning: 1, unknown: 2, ok: 3 };
    rows.sort((a, b) => {
      const s = order[a.hs.status] - order[b.hs.status];
      if (s !== 0) return s;
      return a.item.label.localeCompare(b.item.label, undefined, { numeric: true, sensitivity: 'base' });
    });

    for (const row of rows) {
      const bgStatus = this.mapStatus(row.hs.status);
      table.addRow([
        { order: 0, value: bgStatus, bgStatus },
        { order: 1, value: row.item.label },
        { order: 2, value: row.hs.label },
        { order: 3, value: row.hs.status.toUpperCase() },
        { order: 4, value: row.hs.reason || ' ' },
      ]);
    }
    table.setStretch();
    return table.generateBox();
  }
}
