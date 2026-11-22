import { BOX_TYPE, CHART_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Color } from '@const/color.constants';
import { STATUS } from '@const/healthStatus.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Box, HsTableBox, MenuFormPageItem, Page, Tab, TextBox } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ServerGroup } from '@entity/serverGroup.entity';
import { HealthStatus as HealthStatusEntity, StatusType } from '@entity/healthStatus.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Request } from 'express';
import { Any, FindOptionsWhere, In, IsNull } from 'typeorm';
import { getGroupFoldersMenu } from './AbstractMenu';
import { GraphBuilder } from './GraphBuilder';
import { HealthStatus } from './HealthStatus';
import { HealthStatusTimelineBoxFactory } from './HealthStatusTimelineBuilder';
import { DefaultFolder, DefaultPage } from './MenuDefinitions';
import { makeHWInventory } from './Redfish';
import { Summary } from './Summary';
import { URL } from './URL';

function formatDate(val) {
  if ((val === undefined) || (val === null)) {
    return null;
  }
  if (val instanceof Date) {
    return val.getTime() / 1000;
  }
  if (String(val).match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\\.\d{3})?(Z.*)?/) === null) {
    return null;
  }
  const date = new Date(val);
  try {
    date.toISOString();
  } catch (err) {
    if (err instanceof RangeError) {
      return null;
    }
    throw err;
  }
  return date.getTime() / 1000;
}

const HWINV_LABELS: Record<string, string> = {
  NicId: 'NIC Id',
  Fqdd: 'FQDD',
  OsName: 'OS Name',
  Wwn: 'WWN',
  Wwpn: 'WWPN',
  VirtualWwn: 'Virtual WWN',
  VirtualWwpn: 'Virtual WWPN',
  FirstFctargetWwpn: 'First FC Target WWPN',
  SecondFctargetWwpn: 'Second FC Target WWPN',
  FirstFctargetLun: 'First FC Target LUN',
  SecondFctargetLun: 'Second FC Target LUN',
  AcInput: 'AC Input',
  AcOutput: 'AC Output',
  RaidStatus: 'RAID Status',
  BusProtocol: 'Bus Protocol',
  OutputWatts: 'Output Power',
  RatedMaxOutputPower: 'Rated Max Output',
  Range1MaxInputPowerWatts: 'Range 1 Max Input',
  CacheSizeInMb: 'Cache Size',
};

const HWINV_UNITS: Record<string, Record<string, string>> = {
  'Memory':             { Size: 'MB', Speed: 'MHz', CurrentOperatingSpeed: 'MHz' },
  'Processors':         { CurrentSpeed: 'MHz', MaxSpeed: 'MHz' },
  'Power Supplies':     { OutputWatts: 'W', RatedMaxOutputPower: 'W',
                          Range1MaxInputPowerWatts: 'W', InputVoltage: 'V' },
  'Physical Disks':     { Size: 'GB', FreeSpace: 'GB', UsedSpace: 'GB' },
  'Virtual Disks':      { Size: 'GB' },
  'RAID Controllers':   { CacheSizeInMb: 'MB' },
  'Network Interfaces': { LinkSpeed: 'Mbps' },
};

function relabelHwinvColumn(value: string, tab?: string): string {
  const label = (HWINV_LABELS[value] !== undefined)
      ? HWINV_LABELS[value]
      : value.includes(' ')
          ? value
          : value.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

  const unit = tab ? HWINV_UNITS[tab]?.[value] : undefined;
  return unit ? `${label} [${unit}]` : label;
}

function moveColumnFirst(box: any, label: string, resort: boolean = true): void {
  const header = box?.header;
  if (!Array.isArray(header)) {
    return;
  }
  const from = header.findIndex((h: any) => (h?.value === label));
  if (from <= 0) {
    return;
  }

  const move = (arr: any[]) => { arr.splice(0, 0, ...arr.splice(from, 1)); };
  move(header);
  for (const row of box.rows ?? []) {
    move(row);
  }
  const ex = box.export?.body;
  if (ex) {
    if (Array.isArray(ex.headers)) {
      move(ex.headers);
    }
    for (const values of ex.values ?? []) {
      move(values);
    }
  }

  header.forEach((h: any, i: number) => { h.order = i; });
  for (const row of box.rows ?? []) {
    row.forEach((c: any, i: number) => { c.order = i; });
  }

  if (resort) {
    const cmp = (a: string, b: string) =>
      String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });

    box.rows?.sort((a: any, b: any) => cmp(a?.[0]?.value?.[0], b?.[0]?.value?.[0]));
    ex?.values?.sort((a: any, b: any) => cmp(a?.[0], b?.[0]));
  }
}

export class DellomeFolder extends DefaultFolder {
  hwType: string = 'dellome';
  children?: Array<MenuItem>;
  subsystem: string;

  serverGroupRepository = getDataSource().getRepository(ServerGroup);

  protected async getDeviceFolders(mgmtId: string | undefined, filterIds: Set<string>): Promise<MenuItem[]> {
    const devices = (await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        hw_type: this.hwType,
        subsystem: 'device',
        ...(mgmtId !== undefined ? { parents: { parent: mgmtId } } : {}),
      },
    }))
      .filter(d => !filterIds.has(d.item_id))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    return devices.map(device => new MenuFolder(
      device.label,
      this.hwType + '/device?ids=' + device.item_id,
      this.hwType,
      'device',
      device.item_id,
      DellomeDeviceFolder
    ));
  }
}

export class DellomeRootFolder extends DellomeFolder {

  async getChildren(request?: Request): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/global-health-status', 'global-health-status'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/global-configuration', 'global-configuration'));

    const { groupItems, filterIds } = await getGroupFoldersMenu(
      this.request,
      this.hwType + '/group',
      'group',
      DellomeGroupFolder,
      undefined,
      this.hwType
    );
    menuItems.push(...groupItems);

    const mgmts = (await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'mgmt',
    })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    // single configuration of OpenManage show in the root otherwise in folders by hostcfg
    if (mgmts.length <= 1) {
      menuItems.push(...await this.getDeviceFolders(mgmts[0]?.item_id, filterIds));
      return menuItems;
    }

    for (const mgmt of mgmts) {
      const path = this.hwType + '/mgmt?ids=' + mgmt.item_id;
      menuItems.push(new MenuFolder(mgmt.label, path, this.hwType, 'mgmt', mgmt.item_id, DellomeMgmtFolder));
    }

    return menuItems;
  }
}

export class DellomeMgmtFolder extends DellomeFolder {

  async getChildren(): Promise<MenuItem[]> {
    const { filterIds } = await getGroupFoldersMenu(
      this.request,
      this.hwType + '/group',
      'group',
      DellomeGroupFolder,
      undefined,
      this.hwType
    );
    return this.getDeviceFolders(this.itemId, filterIds);
  }
}

export class DellomeDeviceFolder extends DellomeFolder {

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];
    const id = this.groupedItemId(this.itemId);

    menuItems.push(new MenuLink('Summary', `${this.hwType}/summary?item_id=${id}`, 'summary', id));
    menuItems.push(new MenuLink('Health Status', `${this.hwType}/health-status?item_id=${id}`, 'health-status', id));
    menuItems.push(new MenuLink('Configuration', `${this.hwType}/configuration?item_id=${id}`, 'configuration', id));

    menuItems.push(new MenuFolder(
      'Chassis',
      `${this.hwType}/chassis?ids=${id}`,
      this.hwType,
      'chassis',
      this.itemId,
      DellomeChassisFolder
    ));

    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return [];
  }
}

export class DellomeSubsystemFolder extends DellomeFolder {
  subsystem: string;

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        parents: { parent: this.itemId.toString() },
        subsystem: this.subsystem,
      },
    });

    for (const item of items) {
      const id = this.groupedItemId(item.item_id);
      menuItems.push(new MenuLink(item.label, `${this.hwType}/${this.subsystem}?item_id=${id}`, this.subsystem, id));
    }

    return menuItems;
  }
}

export class DellomeChassisFolder extends DellomeSubsystemFolder {
  subsystem: string = 'chassis';

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        parents: { parent: this.itemId },
        subsystem: this.subsystem,
      },
    });

    for (const item of items) {
      const id = this.groupedItemId(item.item_id);
      menuItems.push(new MenuFolder(
        item.label,
        `${this.hwType}/${this.subsystem}-item?ids=${id}`,
        this.hwType,
        this.subsystem + '-item',
        item.item_id,
        DellomeChassisitemFolder
      ));
    }

    return menuItems;
  }
}

export class DellomeChassisitemFolder extends DellomeSubsystemFolder {
  subsystem: string = 'chassis';

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    const showUtilization = (await this.itemPropertiesRepository.findOneBy({
      item_id: this.itemId,
      property_name: '_utilization',
      property_value: 'true',
    })) !== null;

    const pages = [
      { label: 'Summary', key: 'summary' },
      ...(showUtilization ? [{ label: 'Usage', key: 'utilization' }] : []),
      { label: 'Power Consumption', key: 'power-consumption' },
      { label: 'Power Supply', key: 'power-supply', subsystem: 'powersupply' },
      { label: 'Temperature', key: 'temperature', subsystem: 'temperature' },
    ];

    const id = this.groupedItemId(this.itemId);

    for (const page of pages) {

      if (page.subsystem !== undefined) {
        const exists = await this.objectItemsRepository.existsBy({
          parents: { parent: this.itemId },
          subsystem: page.subsystem,
        });
        if (!exists) {
          continue;
        }
      }
      menuItems.push(new MenuLink(
        page.label,
        `${this.hwType}/${this.subsystem}-${page.key}?item_id=${id}`,
        `${this.subsystem}-${page.key}`,
        this.itemId
      ));
    }

    return menuItems;
  }
}

export class DellomeGroupFolder extends DellomeFolder {
  subsystem: string = 'group';

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    const sGroup = await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          _item: { deletedAt: IsNull() },
        },
      },
      relations: {
        server_group_items: { _item: true },
      },
    });

    if (sGroup) {
      if (sGroup.server_group_items && sGroup.server_group_items.length) {
        menuItems.push(new MenuLink(
          'Totals',
          `${this.hwType}/group-totals?item_id=${this.itemId}&group_id=${this.itemId}`,
          'group-totals',
          this.itemId,
          true
        ));
        menuItems.push(new MenuLink(
          'Configuration',
          `${this.hwType}/group-conf?item_id=${this.itemId}&group_id=${this.itemId}`,
          'group-conf',
          this.itemId,
          true
        ));
      }
      for (const { _item: item } of sGroup.server_group_items) {
        menuItems.push(new MenuFolder(
          item.label,
          `${item.hw_type}/device?ids=${item.item_id}&group_id=${this.itemId}`,
          item.hw_type,
          'device',
          item.item_id,
          DellomeDeviceFolder
        ));
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class DellomePage extends DefaultPage {
  hwType: string = 'dellome';
  hwTypeKey: HwTypeKey = HwTypeKey.DELLOME;
  title: string = 'Dell OpenManage';
  helpUrl: string = 'https://xormon.com/Server-service-processor-monitoring-installation.php#DellOpenManage';

  hwinvKey: string = 'Name';

  withItemId: boolean = true;
  rootFolder: Newable<DefaultFolder> = DellomeRootFolder;

  total: boolean = false;

  group: boolean = false;
}

export class DellomeSummaryPage extends DellomePage {

  async getPage(): Promise<Page> {
    const tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }
    return new Page('Summary', tabs);
  }
}

export class DellomeChassissummaryPage extends DellomePage {

  async getPage(): Promise<Page> {
    const tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }
    return new Page('Summary', tabs);
  }
}

export class DellomeManagerPage extends DellomePage {

  async getPage(): Promise<Page> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

    const table = this.configTable([this.itemId]);
    table.setItemLabel('Manager');
    table.setAcl(this.request);

    const tabs: Tab[] = [{
      title: 'Configuration',
      tabId: 'configuration',
      content: [await table.generate()],
    }];

    return new Page(item.label, tabs);
  }
}

export class DellomeChassisPage extends DellomePage {

  async getPage(): Promise<Page> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

    const tabs: Tab[] = [];

    const table = this.configTable([this.itemId]);
    table.setItemLabel('Chassis');
    table.setAcl(this.request);

    tabs.push({
      title: 'Configuration',
      tabId: 'configuration',
      content: [await table.generate()],
    });

    const temperatures = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        parents: { parent: this.itemId.toString() },
        subsystem: 'temperature',
      },
    });

    tabs.push({
      title: 'Temperatures',
      tabId: 'temperatures',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'temperature')
          .addItems(temperatures.map(i => i.item_id))
          .addMetric('reading_celsius', CHART_TYPE.line, false, 0, Color.metric.primary)
          .setWithoutDeleted(true)
          .setParent({ label: 'Chassis', subsystem: 'chassis' })
          .setLabel('Temperature')
          .generateGraph(),
      ],
    });

    return new Page(item.label, tabs);
  }
}

export class DellomeChassispowerconsumptionPage extends DellomePage {

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      where: { item_id: this.itemId, subsystem: 'chassis' },
    });

    const tabs: Tab[] = [{
      title: 'Power Consumption',
      tabId: 'powerconsumption',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'chassis')
          .addItems(items.map(i => i.item_id))
          .addMetric('average_consumed_watts', CHART_TYPE.line, false, 0, Color.metric.primary)
          .setLabel('Power Consumption')
          .generateGraph(),
      ],
    }];

    return new Page('Power Consumption', tabs);
  }
}

export class DellomeChassistemperaturePage extends DellomePage {

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        parents: { parent: this.itemId },
        subsystem: 'temperature',
      },
    });

    const tabs: Tab[] = [{
      title: 'Temperature',
      tabId: 'temperature',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'temperature')
          .addItems(items.map(i => i.item_id))
          .addMetric('reading_celsius', CHART_TYPE.line, false, 0, Color.metric.primary)
          .setWithoutDeleted(true)
          .setLabel('Temperature')
          .generateGraph(),
      ],
      help: { text: 'How it works?', url: this.helpUrl },
    }];

    return new Page('Temperature', tabs);
  }
}

export class DellomeChassispowersupplyPage extends DellomePage {

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        parents: { parent: this.itemId },
        subsystem: 'powersupply',
      },
    });

    const table = this.configTable(
      items.map(i => i.item_id),
      ['model', 'serialnumber', 'powercapacitywatts', 'lineinputvoltage', 'redundancystate', 'firmware']
    );
    table.setItemLabel('Power Supply');
    table.setAcl(this.request);
    table.setEmptyCellsFiller('N/A');

    const tabs: Tab[] = [{
      title: 'Power Supply',
      tabId: 'powersupply',
      content: [await table.generate()],
    }];

    return new Page('Power Supply', tabs);
  }
}

export class DellomeChassisutilizationPage extends DellomePage {

  getUtilizationMetrics(): string[] {
    return ['cpu', 'io', 'mem'];
  }

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        hw_type: this.hwType,
        subsystem: 'chassis',
        item_id: this.itemId,
      },
    });

    let usageGraph = new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'chassis')
      .addItems(items.map(i => i.item_id));
    for (const metric of this.getUtilizationMetrics()) {
      usageGraph = usageGraph.addMetric(metric, CHART_TYPE.line, false);
    }

    const tabs: Tab[] = [{
      title: 'Usage',
      tabId: 'utilization',
      content: [usageGraph.generateGraph()],
      help: {
        text: 'How it works?',
        url: 'https://xormon.com/server-service-processor-utilization-metrics.php',
      },
    }];

    return new Page('Usage', tabs);
  }
}

export class DellomeTotalsPage extends DellomePage {
  withItemId: boolean = true;

  getUtilizationMetrics(): Record<string, string> {
    return {
      cpu: 'CPU Physical',
      io: 'IO Bus',
      mem: 'Memory Bus',
    };
  }

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      relations: { parents: true },
      where: {
        hw_type: this.hwType,
        subsystem: 'chassis',
        parents: { parent: this.itemId ? this.itemId : undefined },
      },
    });

    const tabs: Tab[] = [];

    tabs.push({
      title: 'Power',
      tabId: 'powerconsumption',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'chassis')
          .addItems(items.map(i => i.item_id))
          .addMetric('average_consumed_watts', CHART_TYPE.area, true)
          .setAggregated()
          .setLabel('Power Consumption')
          .setParent({ label: 'Device', subsystem: 'device' })
          .generateGraph(),
      ],
    });

    const itemsWithUtilization = await this.itemPropertiesRepository.findBy({
      item_id: In(items.map(i => i.item_id)),
      property_name: '_utilization',
      property_value: 'true',
    });

    if (itemsWithUtilization.length > 0) {
      const metrics = this.getUtilizationMetrics();
      for (const metric in metrics) {
        tabs.push({
          title: metrics[metric],
          tabId: metrics[metric],
          content: [
            new GraphBuilder(ClassKey.SERVERSP, this.hwTypeKey, 'chassis')
              .addItems(itemsWithUtilization.map(i => i.item_id))
              .addMetric(metric, CHART_TYPE.line, false)
              .setAggregated()
              .setParent({ label: 'Device', subsystem: 'device' })
              .generateGraph(),
          ],
          help: {
            text: 'How it works?',
            url: 'https://xormon.com/server-service-processor-utilization-metrics.php',
          },
        });
      }
    }

    return new Page('Totals', tabs);
  }
}

export class DellomeGrouptotalsPage extends DellomeTotalsPage { }

export class DellomeGroupconfigurationPage extends DellomePage {
  withItemId: boolean = true;

  async getPage(): Promise<Page> {
    const menuFormPageItem: MenuFormPageItem = {
      hwType: this.hwType,
      subsystem: 'device',
      class: ClassKey.SERVERSP,
    };

    return new Page('Groups Configuration', [], { title: this.title, hwTypes: [menuFormPageItem] });
  }
}

export class DellomeConfigurationPage extends DellomePage {

  getTabs(): Record<string, any>[] {
    return [
      {
        label: 'Chassis',
        id: 'chassis',
        configurationTable: {
          subsystem: 'chassis',
          columns: ['model', 'chassistype', 'manufacturer', 'sku', 'powercapacitywatts'],
          itemLabel: 'Chassis',
        },
      },
      {
        label: 'OpenManage',
        id: 'sp',
        configurationTable: {
          subsystem: 'manager',
          columns: ['license', 'firmware', 'ip_address', 'mac_address'],
          itemLabel: 'OpenManage',
        },
      },
      {
        label: 'Fibre Channel',
        id: 'fibrechannel',
        configurationTable: {
          subsystem: 'fibrechannel',
          columns: ['wwn'],
          itemLabel: 'Fibre Channel',
        },
      },
    ];
  }

  getWareTables(): Record<string, any>[] {
    const makeWareTable = (id: string, title: string) => ({
      id,
      title,
      itemProperty: id,
      columns: [
        { value: 'Id', dataFn: (d) => d.Id },
        { value: 'Name', dataFn: (d) => d.Name },
        { value: 'Version', dataFn: (d) => d.Version },
      ],
      dataFn: (d) => d.Members,
    });

    return [
      makeWareTable('firmwareinventory', 'Firmware Inventory'),

    ];
  }

  async getHWInventory(tabKey: string) {
    const HWINV_HIDDEN_TABS = ['Firmware'];
    let hwinv;
    try {
      hwinv = await makeHWInventory(this.itemId, this.hwType, tabKey, this.total, this.group, this.group_id, this.request);
    } catch (e) {
      console.error(e);
      return null;
    }
    if (hwinv === null) {
      return null;
    }

    for (const subTab of hwinv.subTabs ?? []) {
      for (const box of subTab.content ?? []) {
        for (const header of (box as any).header ?? []) {
          header.value = relabelHwinvColumn(header.value, subTab.title);
        }
        const exportHeaders = (box as any).export?.body?.headers;
        if (Array.isArray(exportHeaders)) {
          (box as any).export.body.headers = exportHeaders.map((h) => relabelHwinvColumn(h, subTab.title));
        }

        moveColumnFirst(box, 'XorMon Device');
      }
    }

    hwinv.subTabs = (hwinv.subTabs ?? []).filter((t) => !HWINV_HIDDEN_TABS.includes(t.title));

    return hwinv;
  }

  async getPage(): Promise<Page> {
    const _tabs: Tab[] = [];

    const whereobj: FindOptionsWhere<ObjectItem> = {
      hw_type: this.hwType,
      subsystem: In(['system', 'manager', 'chassis', 'fibrechannel']),
    };

    if (!this.total) {
      const children = (await this.itemRelationsRepository.find({
        where: { parent: this.itemId },
      })).map(d => d.child);
      whereobj.item_id = In(children);
    }

    const relationsQuery: Record<string, any> = {
      hostcfg_relations: { _hostcfg: true },
    };
    if (this.total) {
      relationsQuery.parents = true;
    }

    const items = await this.objectItemsRepository.find({
      relations: relationsQuery,
      where: whereobj,
    });

    const hostnames = {};
    for (const item of items) {
      const data = item.hostcfg_relations[0]._hostcfg.data;
      hostnames[item.item_id] = {
        value: `${data.proto}://${data.apiHost}`,
        url: data.managementUrl,
      };
    }

    const tabs: any = this.getTabs();
    const manager = tabs.find((t) => t.id === 'sp').configurationTable;
    manager.generatedColumns = {
      hostname: {
        fn: (objectItem) => hostnames[objectItem.item_id],
        label: `${manager.itemLabel} URL`,
      },
    };

    const generateTable = async (definition, total: boolean = false) => {
      const { columns, dataFn, itemProperty } = definition;
      const itemToDevice: Record<string, ObjectItem> = {};

      if (total) {
        columns.splice(1, 0, {
          value: 'Device',
          dataFn: (d) => itemToDevice[d.item_id].label,
          urlFn: (d) => URL.generate(
            this.hwType,
            'configuration',
            itemToDevice[d.item_id].item_id,
            undefined,
            definition.id,
            this.group_id
          ),
        });
      }

      const usedColumns = new Set<string>();
      const rows = [];

      for (const item of items) {
        const itemProperties = await this.itemPropertiesRepository.find({
          where: { item_id: item.item_id, property_name: itemProperty },
        });

        if (total) {
          const parentIds = item.parents.map((ir) => ir.parent);
          itemToDevice[item.item_id] = (await this.objectItemsRepository.find({
            where: { subsystem: 'device', item_id: Any(parentIds) },
          }))[0] ?? null;
        }

        for (const prop of itemProperties) {
          const data = JSON.parse(prop.property_value);
          let extracted = dataFn(data);
          if (extracted === undefined) {
            continue;
          }
          if (!Array.isArray(extracted)) {
            extracted = [extracted];
          }
          for (const row of extracted) {
            const r: Record<string, any> = {};
            row.item_id = item.item_id;
            for (const i in columns) {
              const value = columns[i].dataFn(row);
              if ((value === undefined) || (value === '')) {
                continue;
              }
              usedColumns.add(columns[i].value);
              r[columns[i].value] = {
                value,
                url: columns[i].urlFn ? columns[i].urlFn(row) : undefined,
              };
            }
            rows.push(r);
          }
        }
      }

      const newColumns = (usedColumns.size > 0)
        ? columns.filter((column) => usedColumns.has(column.value))
        : columns;

      const hsTable = this.table();
      for (const header of newColumns) {
        hsTable.addHeader(header);
      }
      for (const row of rows) {
        const r = [];
        for (const i in newColumns) {
          r.push({ ...row[newColumns[i].value], order: i });
        }
        hsTable.addRow(r);
      }
      return hsTable;
    };

    for (const tab of tabs) {
      const ct = this.configTable(
        items.filter(i => i.subsystem === tab.configurationTable.subsystem).map(i => i.item_id),
        tab.configurationTable.columns,
        this.total ? ['device'] : undefined
      );
      ct.setItemLabel(tab.configurationTable.itemLabel);
      ct.setAcl(this.request);
      ct.setEmptyCellsFiller('N/A');
      if (tab.configurationTable.generatedColumns) {
        ct.setGeneratedColumns(tab.configurationTable.generatedColumns);
      }

      const content: Box[] = [await ct.generate()];

      if (!this.total) {
        for (const table of tab.tables ?? []) {
          content.push({
            type: BOX_TYPE.TextBox,
            text: table.title,
            styleClass: TEXT_STYLE_CLASS.h3,
          } as TextBox);
          content.push((await generateTable(table)).generateBox());
        }
      }

      _tabs.push({ title: tab.label, tabId: tab.label, content });
    }

    for (const ware of this.getWareTables()) {
      const wareTable = await generateTable(ware, this.total);
      _tabs.push({
        title: ware.title,
        tabId: ware.id,
        content: [wareTable.generateBox()],
      });
    }

    if (this.hwinvKey !== null) {
      const hwinv = await this.getHWInventory(this.hwinvKey);
      if (hwinv !== null) {
        _tabs.push(hwinv);
      }
    }

    for (const tab of _tabs) {
      for (const box of (tab as any).content ?? []) {
        moveColumnFirst(box, 'Device');
      }
    }

    return new Page('Configuration', _tabs);
  }
}

export class DellomeGlobalconfigurationPage extends DellomeConfigurationPage {
  total: boolean = true;
}

export class DellomeGroupconfPage extends DellomeConfigurationPage {
  group: boolean = true;
}

export class DellomeHealthstatusPage extends DellomePage {
  getTabConf(): Record<string, any> {
    return {
      sp: {
        subsystem: 'manager',
        tab: 'SP',
        tables: [],
        logs: true,
      },
      chassis: {
        subsystem: 'chassis',
        tab: 'Chassis',
        tables: [{
          title: 'Power Supplies',
          headers: [
            { value: 'Status', dataFn: (d) => d.Status.Health },
            { value: 'Power Supply', dataFn: (d) => d.SerialNumber },
          ],
          dataFn: (d) => d.powersupplies,
        }],
      },
      system: {
        subsystem: 'system',
        tab: 'System',
        tables: [{
          title: 'Batteries',
          headers: [
            { value: 'Status', dataFn: (d) => d.Condition },
            { value: 'Battery', dataFn: (d) => d.BatteryName },
          ],
          dataFn: (d) => d.Battery,
        }, {
          title: 'Processors',
          headers: [
            { value: 'Status', dataFn: (d) => d.Status.HealthRollUp ?? d.Status.HealthRollup ?? d.Status.Health },
            { value: 'Processors', dataFn: (d) => d.Model },
          ],
          dataFn: (d) => d.ProcessorSummary,
        }, {
          title: 'Memory',
          headers: [
            { value: 'Status', dataFn: (d) => d.Status.HealthRollUp ?? d.Status.HealthRollup ?? d.Status.Health },
            { value: 'Memory GB', dataFn: (d) => d.TotalSystemMemoryGiB },
          ],
          dataFn: (d) => d.MemorySummary,
        }],
        logs: true,
      },
    };
  }

  private getByPath(obj: any, path: any) {
    let o = obj;
    if (!Array.isArray(path)) {
      path = [path];
    }
    for (const p of path) {
      o = o[p];
    }
    return o;
  }

  private async getHsOverview(ids: string[]) {
    return await new HealthStatus().getStatusByIds(
      ids,
      'Name',
      [StatusType.HEALTH],
      {
        header: 'System',
        cell: (subsystem) => (subsystem === 'manager')
          ? 'Service Processor'
          : `${subsystem[0].toUpperCase()}${subsystem.slice(1).toLowerCase()}`,
      }
    );
  }

  async getPage(): Promise<Page> {
    const tabs: Tab[] = [];
    const tabConf: any = this.getTabConf();
    const tabContent: Record<string, Box[]> = {};

    for (const tabKey in tabConf) {
      const { subsystem, tables, tab } = tabConf[tabKey];

      const whereobj: FindOptionsWhere<ObjectItem> = {
        hw_type: this.hwType,
        subsystem: subsystem,
      };
      if (!this.total) {
        const children = (await this.itemRelationsRepository.find({
          where: { parent: this.itemId },
        })).map(d => d.child);
        whereobj.item_id = In(children);
      }
      const items = await this.objectItemsRepository.find({
        relations: { parents: { _parent: true } },
        where: whereobj,
      });

      tabConf[tabKey].items = items;
      const contents: Box[] = [];

      for (const { headers, dataFn, title } of tables) {
        if (this.total) {
          headers.splice(1, 0, { value: 'SP', dataFn: (d) => d.parent.label });
        }
        const hsTable = this.table();
        for (const header of headers) {
          if (header.value === 'Status') {
            header.styleClass = TABLE_STYLE_CLASS.healthStatus;
          }
          hsTable.addHeader(header);
        }

        for (const item of items) {
          const itemProperties = await this.itemPropertiesRepository.find({
            where: { item_id: item.item_id, property_name: 'health_status_data' },
          });
          for (const prop of itemProperties) {
            const data = JSON.parse(prop.property_value);
            let extracted = dataFn(data);
            if (extracted === undefined) {
              continue;
            }
            if (!Array.isArray(extracted)) {
              extracted = [extracted];
            }
            for (const row of extracted) {
              const r = [];
              if (this.total) {
                row.parent = item.parents.find((ir) => ir._parent.subsystem === 'device')._parent;
              }
              for (const i in headers) {
                const cell: any = { order: i, value: headers[i].dataFn(row) };
                if (headers[i].value === 'Status') {
                  cell.bgStatus = HealthStatus.transformEntityStatus(row.nghs);
                }
                if (this.total && (headers[i].value === 'SP')) {
                  cell.url = URL.generate(this.hwType, 'health-status', row.parent.item_id, undefined, tab, this.group_id);
                }
                r.push(cell);
              }
              hsTable.addRow(r);
            }
          }
        }

        if (!hsTable.isEmpty()) {
          contents.push({
            type: BOX_TYPE.TextBox,
            text: title,
            styleClass: TEXT_STYLE_CLASS.h3,
          } as TextBox);
          contents.push(hsTable.generateBox());
        }
      }
      tabContent[tabKey] = contents;
    }

    if (!this.total) {
      const logHeaders = [
        { value: 'Created', number: true, unit: UNIT.timestamp },
        { value: 'Severity' },
        { value: 'Service' },
        { value: 'Message' },
      ];
      const logTransform = { [UNIT.timestamp]: formatDate };

      const logConfs = Object.entries(tabConf)
        .filter(([tab, conf]) => (conf as any).logs ?? false)
        .map(([tab, conf]) => ({
          ids: tabConf[tab].items.map(i => i.item_id),
          content: tabContent[tab],
        }));

      for (const { ids, content } of logConfs) {
        const logsTable = this.table();
        for (const header of logHeaders) {
          logsTable.addHeader(header);
        }
        const itemProperties = await this.itemPropertiesRepository.find({
          where: { item_id: In(ids), property_name: 'logs' },
        });
        for (const ip of itemProperties) {
          const data = JSON.parse(ip.property_value);
          for (const logType in data.logs ?? {}) {
            for (const log of data.logs[logType].Members ?? []) {
              log.Service = data.logs[logType].info.Name ?? '';
              const lsIndex = log.Service.lastIndexOf('Log Service');
              if (lsIndex !== -1) {
                log.Service = log.Service.substring(0, lsIndex);
              }
              const r = [];
              for (const i in logHeaders) {
                const value = (logTransform[logHeaders[i].unit] ?? ((x) => x))(log[logHeaders[i].value]);
                r.push({ order: i, value });
              }
              logsTable.addRow(r);
            }
          }
        }
        content.push(
          { type: BOX_TYPE.TextBox, text: 'Logs', styleClass: TEXT_STYLE_CLASS.h3 } as TextBox,
          await logsTable.generateBox()
        );
      }
    }

    const overviewContent: Box[] = [];

    if (this.total) {

      const treeData: Record<string, any> = Object.keys(tabConf).reduce(
        (acc, cur) => ({
          ...acc,
          [cur]: tabConf[cur].items.map(i => {
            const device = i.parents.find(p => (p._parent.subsystem === 'device'))._parent;
            return { name: device.label, parent: device.item_id, item_id: i.item_id };
          }),
        }),
        {}
      );

      const rows = [];
      const ids = [];
      for (const sp of treeData.sp ?? []) {
        const obj: any = { ...sp };
        obj.chassis = (treeData.chassis ?? []).filter(x => [obj.item_id, obj.parent].includes(x.parent));
        obj.system = (treeData.system ?? []).filter(x => [
          obj.item_id, obj.parent, ...(obj.chassis ?? []).map(ch => ch.item_id),
        ].includes(x.parent));
        rows.push(obj);
        ids.push(obj.item_id, ...obj.chassis.map(x => x.item_id), ...obj.system.map(x => x.item_id));
      }

      const hs = await getDataSource().getRepository(HealthStatusEntity).find({
        where: { item_id: In(ids), type: StatusType.HEALTH },
      });
      const hsIdx = {};
      for (const o of hs) {
        hsIdx[o.item_id] = o;
      }
      for (const row of rows) {
        row.hs = hsIdx[row.item_id] ?? {};
        for (const o of [...row.chassis, ...row.system]) {
          o.hs = hsIdx[o.item_id] ?? {};
        }
      }

      const extractProp = (row, property) =>
        [row, ...row.chassis, ...row.system].map(r => this.getByPath(r, property));

      const getHighestSeverity = (items) => {
        let calculated: any = STATUS.OK;
        const severity: any[] = [STATUS.OK, STATUS.WARNING, STATUS.CRITICAL];
        for (const item of items) {
          const status = item.hs.status;
          if (status !== calculated) {
            const index = severity.indexOf(status);
            if ((index !== -1) && (severity.indexOf(calculated) < index)) {
              calculated = status;
            }
          }
        }
        return calculated;
      };

      const columns: Record<string, any>[] = [
        {
          header: { value: 'Name' },
          dataFn: (d) => d.name,
          urlFn: (d) => URL.generate(this.hwType, 'health-status', d.parent, undefined, 'Overview', this.group_id),
          aclFn: (d) => d.item_id,
        },
        {
          header: { value: 'Last update', number: true, unit: UNIT.timestamp },
          dataFn: (d) => extractProp(d, ['hs', 'updatedAt']).map(formatDate).reduce((max, c) => c > max ? c : max),
        },
        {
          header: { value: 'Status reason' },

          dataFn: (d) => extractProp(d, ['hs', 'data']).filter(x => (x ?? '').trim()).join('; '),
        },
      ];
      if (tabConf.system) {
        columns.unshift({
          header: { value: 'System', styleClass: TABLE_STYLE_CLASS.healthStatus },
          dataFn: (d) => getHighestSeverity(d.system),
        });
      }
      if (tabConf.chassis) {
        columns.unshift({
          header: { value: 'Chassis', styleClass: TABLE_STYLE_CLASS.healthStatus },
          dataFn: (d) => getHighestSeverity(d.chassis),
        });
      }
      if (tabConf.sp) {
        columns.unshift({
          header: { value: 'Service Processor', styleClass: TABLE_STYLE_CLASS.healthStatus },
          dataFn: (d) => d.hs.status,
        });
      }

      const table = this.table();
      for (const column of columns) {
        table.addHeader(column.header);
      }
      for (const row of rows) {
        const r = [];
        for (const i in columns) {
          const cell: any = { order: i, value: columns[i].dataFn(row) };
          if (columns[i].urlFn) {
            cell.url = columns[i].urlFn(row);
          }
          if (columns[i].header.styleClass === TABLE_STYLE_CLASS.healthStatus) {
            cell.bgStatus = HealthStatus.transformEntityStatus(cell.value ?? STATUS.UNKNOWN);
          }
          if (columns[i].aclFn) {
            const id = columns[i].aclFn(row);
            if ((await ACLCheck.filterItemsWithRequest(this.request, [id])).length === 0) {
              continue;
            }
          }
          r.push(cell);
        }
        table.addRow(r);
      }

      const timelineHsBox: HsTableBox = {
        ...table.generateBox(),
        type: BOX_TYPE.HsTableBox,
        stateTimelineBox: await HealthStatusTimelineBoxFactory.createForSingleType([
          ...(tabConf?.system?.items ?? []).map(i => i.item_id),
          ...(tabConf?.chassis?.items ?? []).map(i => i.item_id),
          ...(tabConf?.sp?.items ?? []).map(i => i.item_id),
        ], StatusType.HEALTH, undefined, undefined, undefined, 'device', true, true, this.request?.headers?.['x-timezone'] as string),
      };
      overviewContent.push(timelineHsBox);

    } else {
      overviewContent.push(await this.getHsOverview([
        ...(tabConf?.system?.items ?? []).map(i => i.item_id),
        ...(tabConf?.chassis?.items ?? []).map(i => i.item_id),
        ...(tabConf?.sp?.items ?? []).map(i => i.item_id),
      ]));
    }

    if ((Object.keys(tabConf).length > 1) || this.total) {
      tabs.push({ title: 'Overview', tabId: 'overview', content: overviewContent });
    }

    if (!this.total) {
      const tabsToPush = [
        { title: 'System', tabId: 'system', key: 'system' },
        { title: 'Chassis', tabId: 'chassis', key: 'chassis' },
        { title: 'SP', tabId: 'sp', key: 'sp' },
      ];
      for (const { title, tabId, key } of tabsToPush) {
        if (tabConf[key] === undefined) {
          continue;
        }
        tabs.push({
          title,
          tabId,
          content: [
            await this.getHsOverview(tabConf[key].items.map(i => i.item_id)),
            ...tabContent[key],
          ],
        });
      }
    }

    return new Page('Health Status', tabs);
  }
}

export class DellomeGlobalhealthstatusPage extends DellomeHealthstatusPage {
  total: boolean = true;
}
