import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { StorDeviceFolder, StorHealthstatusPage, StorRootFolder, StorCapacityPage } from "./Stor";
import { PerformanceTable } from "./PerformanceTable";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import * as Menu from './Menu';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";
import { CapacityTable } from "./CapacityTable";
import { HealthStatus } from "./HealthStatus";
import { ConfigurationTable } from "./ConfigurationTable";
import { ITableColumn, Table } from "./Table";
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { ClassKey } from "@xormon/common/constants/class.constants";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { URL } from './URL';
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";

function convertArrayToObject(arr) {
  return arr.reduce((acc, curr) => {
    if (curr.property_name) { // Check if property_name exists
      acc[curr.property_name] = curr.property_value;
    }
    return acc;
  }, {});
}


class ExagridFolder {
  hwType: string = HwTypeKey.EXAGRID;
  children?: Array<MenuItem>;
  itemId: string;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  constructor(itemId?: string) {
    if (itemId !== null) {
      this.itemId = itemId.toString();
    }
  }

  protected makeMenuLinks(items: { key: string; label: string }[], prefix?: string): MenuLink[] {
    if (prefix) {
      return items.map(({ key, label }) => (
        new MenuLink(label, this.hwType + `/${prefix}-${key}?item_id=` + this.itemId, `${prefix}-${key}`)
      ));
    }

    return items.map(({ key, label }) => (
      new MenuLink(label, this.hwType + `/${key}?item_id=` + this.itemId, `${key}`)
    ));
  }
}

export class ExagridServerFolder extends ExagridFolder {
  async getChildren() {
    const items: { key: string; label: string }[] = [
      { label: 'CPU', key: 'cpu' },
      { label: 'Memory', key: 'memory' },
      { label: 'Capacity', key: 'capacity' },
      { label: 'Data', key: 'data' },
    ];

    const menuItems: MenuItem[] = this.makeMenuLinks(items, 'server');
    const servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        parents: {
          parent: this.itemId
        },
        subsystem: 'server',
      }, relations: {
        parents: true
      }
    });

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let server of servers) {
      let path = this.hwType + '/server-item?ids=' + server.item_id;
      menuItems.push(new MenuFolder(server.label, path, this.hwType, 'server-item', server.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getPath() { }
}

export class ExagridServeritemFolder extends ExagridFolder {
  async getChildren() {
    const menuItems: MenuItem[] = this.makeMenuLinks([{ label: 'Totals', key: 'server' }]);
    const items: { key: string; label: string }[] = [
      // { label: 'Configuration', key: 'configuration-server' },
      { label: 'Capacity', key: 'capacity-server' },
      // { label: 'Health Status', key: 'health-status-server' },
    ];
    menuItems.push(...this.makeMenuLinks(items));
    const subsystems: [key: string, label: string][] = [['ethport', 'Port (ETH)']];
    for (let [key, label] of subsystems) {
      const path = this.hwType + '/' + key + '?ids=' + this.itemId;
      menuItems.push(new MenuFolder(label, path, this.hwType, key, this.itemId));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class ExagridEthportFolder extends ExagridFolder {
  async getChildren() {
    const items: { key: string; label: string }[] = [
      { label: 'Data', key: 'data' },
      { label: 'Packet', key: 'packet' },
      { label: 'Error', key: 'error' },
    ];

    const menuItems: MenuItem[] = this.makeMenuLinks(items, 'ethport');
    let path = this.hwType + '/ethport-items?ids=' + this.itemId;
    menuItems.push(new MenuFolder('Items', path, this.hwType, 'ethport', this.itemId));
    this.children = menuItems;

    return menuItems;
  }
}

export class ExagridSubsystemItemsFolder extends ExagridFolder {
  subsystem: string;

  constructor(itemId: string, subsystem: string) {
    super(itemId);
    this.subsystem = subsystem;
  }

  async getChildren() {
    let menuItems = [];

    const items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      },
      where: {
        parents: {
          parent: this.itemId.toString()
        },
        subsystem: this.subsystem
      }
    })

    for (let item of items) {
      menuItems.push(new MenuLink(item.label, this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id, item.subsystem))
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class ExagridEthportitemsFolder extends ExagridSubsystemItemsFolder {
  constructor(itemId: string) {
    super(itemId, 'ethport')
  }
}

export class ExagridPage {
  hwType: string = HwTypeKey.EXAGRID;
  page: Page;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  constructor(
    public itemId: string,
    public request: Request
  ) { }

  async getPath() {
    let root = new StorRootFolder(this.hwType);
    let menuItems = await root.getChildren();

    for (const menuItem of menuItems) {
      if (menuItem.subsystem === 'device') {
        const deviceFolder = new StorDeviceFolder(this.hwType, 'device', menuItem.itemId);
        menuItem.children = await deviceFolder.getChildren();
      }
    }

    return menuItems;
  }
}

abstract class ExagridSingleItemPage extends ExagridPage {
  subsystem: string;

  constructor(itemId: string, request: Request, subsystem?: string) {
    super(itemId, request);
    if (subsystem) {
      this.subsystem = subsystem;
    }
  }

  async getPath(subsystem?: string, items?: boolean) {

    let root = new StorRootFolder(this.hwType);
    let menuItems = await root.getChildren();
    const item = await this.objectItemsRepository.findOne({
      where: {
        item_id: this.itemId
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const device = item.subsystem === 'device'
      ? item
      : item.parents.find(parent => parent._parent.subsystem === 'device')?._parent;
    const serverId = item.subsystem === 'device'
      ? undefined
      : item.subsystem === 'server'
        ? this.itemId
        : item.parents.find(parent => parent._parent.subsystem === 'server')._parent.item_id;

    for (const menuItem of menuItems) {
      if (!device || !(menuItem.subsystem === 'device' && menuItem.itemId === device.item_id)) {
        continue;
      }

      const deviceFolder = new StorDeviceFolder(this.hwType, 'device', device.item_id);

      menuItem.children = await deviceFolder.getChildren();
      for (const deviceItem of menuItem.children) {
        if (deviceItem.subsystem !== 'server') {
          continue;
        }

        const siteFolder = new ExagridServerFolder(device.item_id);
        deviceItem.children = await siteFolder.getChildren();
        for (const siteItem of deviceItem.children) {
          if (siteItem.subsystem !== 'server-item' || siteItem.itemId !== serverId) {
            continue;
          }

          const siteItemFolder = new ExagridServeritemFolder(serverId);
          siteItem.children = await siteItemFolder.getChildren();
          if (!subsystem) {
            break;
          }

          for (const subsystemItem of siteItem.children) {
            if (subsystemItem.subsystem !== subsystem) {
              continue;
            }

            const subsystemLabel = subsystem.charAt(0).toUpperCase() + subsystem.slice(1);
            const subsystemFolder = new (<any>Menu)[`Exagrid${subsystemLabel}Folder`](serverId);
            subsystemItem.children = await subsystemFolder.getChildren();
            if (items) {
              for (const subsytemChild of subsystemItem.children) {
                if (subsytemChild.title !== 'Items') {
                  continue;
                }

                const itemsFolder = new (<any>Menu)[`Exagrid${subsystemLabel}itemsFolder`](serverId);
                subsytemChild.children = await itemsFolder.getChildren();
                break;
              }
            }

            break;
          }
        }
      }
    }

    return menuItems;
  }
}

class ExagridMetrics extends Metric {
  constructor(subsystem: string, metric: string) {
    super();
    this.metric = metric;
    const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.EXAGRID, subsystem, metric);
    if (definition) {
      Object.assign(this, definition);
    }
  }

  getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string, aggregate?: MetricAggregate) {
    this.type = type;
    this.stacked = stacked || false;
    this.order = order || 0;
    this.color = color || undefined;
    this.aggregate = aggregate || undefined;

    return this;
  }
}

abstract class ExagridServerItemPage extends ExagridSingleItemPage {

  async getIds() {
    return (await this.objectItemsRepository.find({
      where: {
        parents: {
          parent: this.itemId
        },
        subsystem: this.subsystem,
      }, relations: {
        parents: true
      }
    })).map(subs => subs.item_id);
  }

  async getPath(subsystem?: string, items?: boolean) {
    return await super.getPath(this.subsystem ? this.subsystem : subsystem, items);
  }

  protected getMetricByIds({ uuids, aggregated = true }: Pick<FourGraphBox, 'uuids' | 'aggregated'>) {
    return (title: string, metric: string, ...data: Parameters<ExagridMetrics['getGraph']>): Tab => {
      return {
        title,
        content: [
          {
            uuids,
            type: BOX_TYPE.FourGraphBox,
            aggregated,
            metrics: [new ExagridMetrics(this.subsystem, metric).getGraph(...data)],
          } as FourGraphBox,
        ],
      };
    };
  }

  protected getMetricsByIds({ uuids }: Pick<FourGraphBox, 'uuids'>) {
    return (title: string, data: [metric: string, ...data: Parameters<ExagridMetrics['getGraph']>][]): Tab => {
      return {
        title,
        content: [
          {
            uuids,
            type: BOX_TYPE.FourGraphBox,
            aggregated: false,
            metrics: data.map(([metric, ...rest]) => new ExagridMetrics(this.subsystem, metric).getGraph(...rest))
          } as FourGraphBox,
        ],
      };
    };
  }
}

class ExagridTabs extends ExagridServerItemPage {
  pageTitle: string;
  singleMetricGraphs?: Parameters<ReturnType<typeof this.getMetricByIds>>[];
  multipleMetricGraphs?: [tabPosition: number, ...data: Parameters<ReturnType<typeof this.getMetricsByIds>>][];

  constructor(itemId: string, request: Request, subsystem?: string) {
    super(itemId, request, subsystem);
  }

  async getPage() {
    const tabs: Tab[] = [];
    const ids = await this.getIds();

    if (this.singleMetricGraphs) {
      const getMetric = this.getMetricByIds({ uuids: ids });
      tabs.push(...this.singleMetricGraphs.map(metricParms => getMetric(...metricParms)));
    }

    if (this.multipleMetricGraphs) {
      const getMetric = this.getMetricsByIds({ uuids: ids });
      this.multipleMetricGraphs.forEach(([tabPosition, ...metricParms]) => {
        if (isNaN(tabPosition)) {
          tabs.push(getMetric(...metricParms));
          return;
        }

        tabs.splice(tabPosition, 0, getMetric(...metricParms));
      });
    }

    this.page = new Page(this.pageTitle, tabs);
    return this.page;
  }
}

class ExagridServerTabs extends ExagridTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'server');
  }
}

class ExagridEthportTabs extends ExagridTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'ethport');
  }
}

export class ExagridServerdataPage extends ExagridServerTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Server Data';
    this.singleMetricGraphs = [
      ['Sum', 'data_rate', CHART_TYPE.area, true],
      ['Read', 'read', CHART_TYPE.area, true],
      ['Write', 'write', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class ExagridServercpuPage extends ExagridServerTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Server CPU';
    this.singleMetricGraphs = [
      ['Load', 'cpu_busy', CHART_TYPE.line],
    ];
  }
}

export class ExagridServermemoryPage extends ExagridServerTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Server Memory';
    this.singleMetricGraphs = [
      ['Memory', 'memory_total', CHART_TYPE.line],
      ['Used', 'memory_used', CHART_TYPE.area, true],
      ['Free', 'memory_free', CHART_TYPE.area, true],
//      ['Cached', 'memory_cached', CHART_TYPE.area, true],
//      ['Buffer', 'memory_buffer', CHART_TYPE.area, true],
    ];
  }
}

export class ExagridServercapacityPage extends ExagridServerTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Server Capacity';
    // !missing capaciy in entite
    this.singleMetricGraphs = [
       ['Used', 'capacity_used', CHART_TYPE.area, true],
       ['Used %', 'capacity_used_percent', CHART_TYPE.line],
    ];
    // this.multipleMetricGraphs = [
    //   [0, 'Capacity', [
    //     ['capacity_total', CHART_TYPE.line, false, 0, Color.palette.black, METRIC_AGGREGATE.sum],
    //     ['capacity_used', CHART_TYPE.area, true, 1, Color.palette.red, METRIC_AGGREGATE.sum],
    //     ['capacity_free', CHART_TYPE.area, true, 2, Color.palette.green, METRIC_AGGREGATE.sum],
    //   ]]
    // ];
  }
}

export class ExagridServernetworkPage extends ExagridServerTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Server Packet';
    this.singleMetricGraphs = [
      ['Sum', 'packet_rate', CHART_TYPE.area, true],
      ['Packet Read', 'read_packet', CHART_TYPE.area, true],
      ['Packet Write', 'write_packet', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write_packet', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write, METRIC_AGGREGATE.sum],
        ['read_packet', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class ExagridEthportdataPage extends ExagridEthportTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Port Data';
    this.singleMetricGraphs = [
      ['Sum', 'data_rate', CHART_TYPE.area, true],
      ['Read', 'read', CHART_TYPE.area, true],
      ['Write', 'write', CHART_TYPE.area, true],
      ['Packet Read', 'read_packet', CHART_TYPE.area, true],
      ['Packet Write', 'write_packet', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write, METRIC_AGGREGATE.sum],
        ['read', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class ExagridEthporterrorPage extends ExagridEthportTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Port Error';
    this.singleMetricGraphs = [
      ['Read', 'read_error', CHART_TYPE.area, true],
      ['Write', 'write_error', CHART_TYPE.area, true],
    ];

    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write_error', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write, METRIC_AGGREGATE.sum],
        ['read_error', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class ExagridEthportpacketPage extends ExagridEthportTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Port Packet';
    this.singleMetricGraphs = [
      ['Sum', 'packet_rate', CHART_TYPE.area, true],
      ['Read', 'read_packet', CHART_TYPE.area, true],
      ['Write', 'write_packet', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write_packet', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write, METRIC_AGGREGATE.sum],
        ['read_packet', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

class SubsystemItemPage extends ExagridServerItemPage {

  singleMetricGraphs: Parameters<ReturnType<typeof this.getMetricByIds>>[];
  multipleMetricGraphs?: [tabPosition: number, ...data: Parameters<ReturnType<typeof this.getMetricsByIds>>][];

  async getPage() {

    const tabs: Tab[] = [];
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId })

    if (this.singleMetricGraphs) {
      const getMetric = this.getMetricByIds({ uuids: [item.item_id], aggregated: false });
      tabs.push(...this.singleMetricGraphs.map(metricParms => getMetric(...metricParms)));
    }

    if (this.multipleMetricGraphs) {
      const getMetric = this.getMetricsByIds({ uuids: [item.item_id] });
      this.multipleMetricGraphs.forEach(([tabPosition, ...metricParms]) => {
        if (isNaN(tabPosition)) {
          tabs.push(getMetric(...metricParms));
          return;
        }

        tabs.splice(tabPosition, 0, getMetric(...metricParms));
      });
    }

    this.page = new Page(item.label, tabs);
    return this.page;
  }

  async getPath() {
    const superPath = await super.getPath(this.subsystem, true);
    return superPath;
  }
}

export class ExagridServerPage extends SubsystemItemPage {

  constructor(itemId: string, request: Request) {
    super(itemId, request, 'server');

    this.singleMetricGraphs = [
      ['Data', 'data_rate', CHART_TYPE.line],
      ['Read', 'read', CHART_TYPE.line],
      ['Write', 'write', CHART_TYPE.line],
      ['Load', 'cpu_busy', CHART_TYPE.line],
    ];

    this.multipleMetricGraphs = [
      [4, 'Memory', [
        ['memory_used', CHART_TYPE.area, true, 0, Color.exagrid.metric.memory.used, METRIC_AGGREGATE.sum],
        ['memory_buffer', CHART_TYPE.area, true, 1, Color.exagrid.metric.memory.buffer, METRIC_AGGREGATE.sum],
        ['memory_cached', CHART_TYPE.area, true, 2, Color.exagrid.metric.memory.cached, METRIC_AGGREGATE.sum],
        ['memory_free', CHART_TYPE.area, true, 3, Color.exagrid.metric.memory.free, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class ExagridCapacityserverPage extends SubsystemItemPage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'server');

    this.multipleMetricGraphs = [
      [4, 'Next Backup Free Space', [
        ['landing_capacity_free', CHART_TYPE.area, true, 0, Color.exagrid.metric.backup.landing, METRIC_AGGREGATE.sum],
        ['retention_capacity_free', CHART_TYPE.area, true, 1, Color.exagrid.metric.backup.retention, METRIC_AGGREGATE.sum],
      ]],
      [4, 'Consumption', [
        ['prim_shares_retention_capacity_used', CHART_TYPE.area, true, 0, Color.exagrid.metric.consumption.shares, METRIC_AGGREGATE.sum],
        ['replicas_retention_capacity_used', CHART_TYPE.area, true, 1, Color.exagrid.metric.consumption.replicas, METRIC_AGGREGATE.sum],
        ['all_retention_capacity_pending', CHART_TYPE.area, true, 2, Color.exagrid.metric.consumption.pending, METRIC_AGGREGATE.sum],
      ]],
      [4, 'Deduplication', [
        ['deduplication_data_rate', CHART_TYPE.line, false, 0, Color.exagrid.metric.deduplication.dataRate],
        ['deduplication_capacity_pending', CHART_TYPE.line, false, 1, Color.exagrid.metric.deduplication.capacityPending],
      ]],
    ];
  }
}

export class ExagridConfigurationPage extends ExagridPage {

  async getPage() {
    const tabs: Tab[] = [];

    const items = await this.objectItemsRepository.find({
      where: {
          hw_type: HwTypeKey.EXAGRID,
          subsystem: 'server',
          parents: {
              parent: this.itemId
          },

      },
      relations: {
          parents: true
      }
    })

    let servers = [];
    const serverLabels = {};

    for (let item of items) {
        // console.log(item);
        servers = [...servers, item['item_id']];
        serverLabels[item['item_id']] = item['label'];
    }

    // console.log("servers: ", servers);

    const serverTable = new Table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'IP / Hostname' })
      .addHeader({ value: 'Model' })
      .addHeader({ value: 'Version' })
      .addHeader({ value: 'Uptime' })
      .addHeader({ value: 'Capacity Total', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.tebi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.tebi, multiplier: 1024 })
      .addHeader({ value: 'Capacity Free', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.tebi, multiplier: 1024 });

    tabs.push({
      title: 'Configuration',
      content: [
        serverTable.generateBox(),
      ],
    });

    for (const server of servers) {
      let itemProperties = await this.itemPropertiesRepository.find({
        where: {
          item_id: server,
        }
      });
      if (itemProperties) {
        const row = convertArrayToObject(itemProperties);
        serverTable.addRow([
          { order: 0, value: serverLabels[server] },
          { order: 1, value: row.hostname },
          { order: 2, value: row.model },
          { order: 3, value: row.version },
          { order: 4, value: row.uptime },
          { order: 5, value: row.capacity_total},
          { order: 6, value: row.capacity_used },
          { order: 7, value: row.capacity_free },
        ]);
      }
    }


    this.page = new Page("Configuration", tabs);

    return this.page;

  }
}

export class ExagridConfigurationserverPage extends SubsystemItemPage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'server');

  }
}

export class ExagridHealthstatusserverPage extends SubsystemItemPage {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'server');

  }
}

export class ExagridEthportPage extends SubsystemItemPage {

  constructor(itemId: string, request: Request) {
    super(itemId, request, 'ethport');

    this.singleMetricGraphs = [
      ['Data', 'data_rate', CHART_TYPE.line],
      ['Read', 'read', CHART_TYPE.line],
      ['Write', 'write', CHART_TYPE.line],
      ['Packet', 'packet_rate', CHART_TYPE.line],
      ['Packet Read', 'read_packet', CHART_TYPE.line],
      ['Packet Write', 'write_packet', CHART_TYPE.line],
      ['Error Write', 'write_error', CHART_TYPE.line],
      ['Error Read', 'read_error', CHART_TYPE.line],
    ];
  }
}

export class ExagridCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {

        let page = await (new StorCapacityPage(this.itemId, this.request)).getPage();

        const parentDevice = await this.objectItemsRepository.findOne({
            where: {
              item_id: this.itemId,
              hw_type: HwTypeKey.EXAGRID
            }
          });

        const servers = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.EXAGRID,
                subsystem: 'server',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        })

        page.tabs.push({
            title: "Site",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Site", [
                    {
                        label: "Capacity",
                        subheader: [{
                            label: "Total Allocation",
                            metric: "capacity_total"
                        }]
                    },
                    {
                        label: "Allocation",
                        subheader: [{
                            label: "Landing Zone",
                            metric: "landing_capacity_total"
                        }, {
                            label: "Retention",
                            metric: "retention_capacity_total"
                        }]
                    },
                    {
                        label: "Available",
                        subheader: [{
                            label: "Next Backup",
                            metric: "landing_capacity_free"
                        }, {
                            label: "Retention",
                            metric: "retention_capacity_free"
                        }]
                    },
                    {
                        label: "Consumption",
                        subheader: [{
                            label: "Primary Retention",
                            metric: "prim_shares_retention_capacity_used"
                        }, {
                            label: "Replica Retention",
                            metric: "replicas_retention_capacity_used"
                        }, {
                            label: "Pending Purge",
                            metric: "all_retention_capacity_pending"
                        }]
                    },
                ], [parentDevice])
            ]
        })

        page.tabs.push({
            title: "Server",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Server", [
                    {
                        label: "Capacity",
                        subheader: [{
                            label: "Total Allocation",
                            metric: "capacity_total"
                        }]
                    },
                    {
                        label: "Allocation",
                        subheader: [{
                            label: "Landing Zone",
                            metric: "landing_capacity_total"
                        }, {
                            label: "Retention",
                            metric: "retention_capacity_total"
                        }]
                    },
                    {
                        label: "Available",
                        subheader: [{
                            label: "Next Backup",
                            metric: "landing_capacity_free"
                        }, {
                            label: "Retention",
                            metric: "retention_capacity_free"
                        }]
                    },
                    {
                        label: "Consumption",
                        subheader: [{
                            label: "Primary Retention",
                            metric: "prim_shares_retention_capacity_used"
                        }, {
                            label: "Replica Retention",
                            metric: "replicas_retention_capacity_used"
                        }, {
                            label: "Pending Purge",
                            metric: "all_retention_capacity_pending"
                        }]
                    },
                ], servers)
            ]
        })
        page.tabs.shift();  // no pools, no need to have Pool Capacity tab
        return page;
    }

}

