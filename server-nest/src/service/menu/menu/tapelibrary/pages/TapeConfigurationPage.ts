import { TapeLibrarySectionPage } from '../base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../constants/types';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Tab, Box, Page, TextBox } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { In } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Table, ITableColumn } from '@xormon/service/menu/menu/Table';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { URL } from '@xormon/service/menu/menu/URL';
import { Tape, TapeGlobalOverviewColumn } from '@xormon/service/metrics/class/Tape';
import { TapeLibraryConfigurationHelper as Helper } from '../helpers/TapeLibraryConfigurationHelper';
import { getTapeGroupDeviceItemIds } from '../utils/tapeGroupId';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

interface TapeDevice {
  item_id: string;
  label: string;
  hw_type: string;
  type: string;
}

/**
 * Global tape library configuration page.
 * Columns and per-hwType data sources are declared in Tape.ts, so adding a new
 * tape device usually needs no change here.
 */
export class TapeConfigurationPage extends TapeLibrarySectionPage {
  public readonly hwType = 'tape';
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPage(): Promise<Page> {
    return { title: 'Tape Libraries Configuration', tabs: await this.getContent() };
  }

  protected async getPageTitle(): Promise<string> {
    return 'Tape Libraries Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      const devices = await this.loadDevices();
      if (!devices.length) {
        return [this.messageTab('No tape library devices found')];
      }

      const table = await this.buildOverviewTable(devices);
      return [{
        title: 'Library Overview',
        content: [this.heading('Library Overview'), table.generateBox()],
      }];
    } catch (error) {
      return [this.messageTab(`Error loading configuration: ${error?.message || error}`)];
    }
  }

  /** Load every tape device across all supported hwTypes, resolving its vendor label. */
  private async loadDevices(): Promise<TapeDevice[]> {
    const groupItemIds = await getTapeGroupDeviceItemIds(this.group_id, this.request);
    if (groupItemIds && groupItemIds.length === 0) {
      return [];
    }

    let items = await getDataSource().getRepository(ObjectItem).find({
      where: {
        subsystem: 'device',
        hw_type: In(Tape.supportedHwTypes),
        ...(groupItemIds ? { item_id: In(groupItemIds) } : {}),
      },
      relations: { hostcfg_relations: { _hostcfg: true } },
    });

    // Apply ACL: restrict the overview to devices the requesting user may access.
    if (this.request) {
      items = await ACLCheck.filterObjectItemsWithRequest(this.request, items);
    }

    return items
      .map(item => ({
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        type: Helper.getTapeDeviceTypeLabel(item.hostcfg_relations?.[0]?._hostcfg?.data?.device),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  private async buildOverviewTable(devices: TapeDevice[]): Promise<Table> {
    const columns = Tape.globalOverview.columns;
    const table = new Table();
    table.setBoxExport('tape-configuration');
    columns.forEach(col => table.addHeader({ value: col.label, property: col.key, number: !!col.number }));

    for (const device of devices) {
      const config = await this.loadConfig(device);
      // Merge device-level fields so every column resolves uniformly from one record.
      const record = { ...config, deviceLabel: device.label, deviceType: device.type };
      const url = URL.generate(device.hw_type, 'device-configuration', device.item_id, undefined, undefined, this.group_id);
      table.addRow(columns.map((col, order) => this.toCell(col, record, url, order)));
    }

    return table;
  }

  /** Resolve a single cell from the merged record using the column source aliases. */
  private toCell(col: TapeGlobalOverviewColumn, record: Record<string, any>, url: string, order: number): ITableColumn {
    const raw = this.firstValue(record, col.sources);
    let value: string | number;
    if (col.format === 'timestamp') {
      value = Helper.formatTimestampDisplay(raw);
    } else if (col.number) {
      value = Helper.parseNumber(raw) ?? '';
    } else {
      value = Helper.getSafeValue(raw);
    }
    return { order, value, url: col.link ? url : undefined };
  }

  /** Load device config; honors optional per-hwType source overrides from Tape.ts. */
  private async loadConfig(device: TapeDevice): Promise<Record<string, any>> {
    const source = Tape.globalConfigurationSources?.[device.hw_type as HwTypeKey];
    if (source?.load === 'jsonProperty') {
      const key = (source.jsonPropertyKey ?? '').replace('{itemId}', device.item_id);
      const props = await this.repository.getPropertiesForItem(key);
      const parsed = this.parseJson(props?.data);
      if (parsed) {
        return parsed[device.item_id] ?? parsed;
      }
    }
    return this.repository.getPropertiesForItem(device.item_id);
  }

  private firstValue(record: Record<string, any>, sources: string[]): any {
    for (const key of sources) {
      const value = record[key];
      if (value !== undefined && value !== null && value !== '') {
        return value;
      }
    }
    return undefined;
  }

  private parseJson(raw: unknown): Record<string, any> | null {
    if (typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  private heading(text: string): TextBox {
    return { type: BOX_TYPE.TextBox, text, styleClass: TEXT_STYLE_CLASS.h3 } as TextBox;
  }

  private messageTab(text: string): Tab<Box> {
    return { title: 'Library Overview', content: [this.heading(text)] };
  }
}
