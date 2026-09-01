import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { StorDeviceFolder, StorHealthstatusPage, StorRootFolder } from "./Stor";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import * as Menu from './Menu';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";
import { CapacityTable } from "./CapacityTable";
import { HealthStatus } from "./HealthStatus";
import { ITableColumn, Table } from "./Table";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { Request } from "express";
import { URL } from './URL';
import { Summary } from "./Summary";
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";

class EcsFolder {
  hwType: string = HwTypeKey.ECS;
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

export class EcsVdcFolder extends EcsFolder {
  async getChildren() {
    const items: { key: string; label: string }[] = [
      { label: 'TPS', key: 'tps' },
      { label: 'CPU', key: 'cpu' },
      { label: 'Data', key: 'data' },
      { label: 'Disk', key: 'disk' },
      { label: 'Latency', key: 'latency', },
      { label: 'Memory', key: 'memory' },
      { label: 'Network', key: 'network' },
      { label: 'Capacity', key: 'capacity' },
    ];

    const menuItems: MenuItem[] = this.makeMenuLinks(items, 'vdc');
    const vdcs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        parents: {
          parent: this.itemId
        },
        subsystem: 'vdc',
      }, relations: {
        parents: true
      }
    });

    vdcs.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let vdc of vdcs) {
      let path = this.hwType + '/vdc-item?ids=' + vdc.item_id;
      menuItems.push(new MenuFolder(vdc.label, path, this.hwType, 'vdc-item', vdc.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getPath() { }
}

export class EcsVdcitemFolder extends EcsFolder {
  async getChildren() {
    const menuItems: MenuItem[] = this.makeMenuLinks([{ label: 'Totals', key: 'vdc' }]);
    const items: { key: string; label: string }[] = [
      { label: 'Configuration', key: 'configuration-vdc' },
      { label: 'Capacity', key: 'capacity-vdc' },
      { label: 'Health Status', key: 'health-status-vdc' },
    ];
    menuItems.push(...this.makeMenuLinks(items));
    const subsystems = ['Node'];
    for (let subsystem of subsystems) {
      const path = this.hwType + '/' + subsystem + '?ids=' + this.itemId;
      menuItems.push(new MenuFolder(subsystem, path, this.hwType, subsystem.toLowerCase(), this.itemId));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class EcsNodeFolder extends EcsFolder {
  async getChildren() {
    const items: { key: string; label: string }[] = [
      { label: 'TPS', key: 'tps' },
      { label: 'CPU', key: 'cpu' },
      { label: 'Data', key: 'data' },
      { label: 'Disk', key: 'disk' },
      { label: 'Latency', key: 'latency' },
      { label: 'Memory', key: 'memory' },
      { label: 'Network', key: 'network' },
    ];

    const menuItems: MenuItem[] = this.makeMenuLinks(items, 'node');
    let path = this.hwType + '/node-items?ids=' + this.itemId;
    menuItems.push(new MenuFolder('Items', path, this.hwType, 'node', this.itemId));
    this.children = menuItems;

    return menuItems;
  }
}

export class EcsSubsystemItemsFolder extends EcsFolder {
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

export class EcsNodeitemsFolder extends EcsSubsystemItemsFolder {
  constructor(itemId: string) {
    super(itemId, 'node')
  }
}

export class EcsPage {
  hwType: string = HwTypeKey.ECS;
  page: Page;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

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

// export class EcsVdcTotalPage extends EcsPage {

//   async getPath() {
//     let menuItems = await super.getPath();

//     for (const menuItem of menuItems) {
//       if (menuItem.subsystem === 'device' && menuItem.itemId === this.itemId) {
//         for (const deviceItem of menuItem.children) {
//           if (deviceItem.subsystem === 'vdc') {
//             const vdc = new EcsVdcFolder(this.itemId);
//             deviceItem.children = await vdc.getChildren();
//           }
//         }
//       }
//     }

//     return menuItems;
//   }
// }

abstract class EcsSingleItemPage extends EcsPage {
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
    const vdcId = item.subsystem === 'device'
      ? undefined
      : item.subsystem === 'vdc'
        ? this.itemId
        : item.parents.find(parent => parent._parent.subsystem === 'vdc')._parent.item_id;

    for (const menuItem of menuItems) {
      if (!device || !(menuItem.subsystem === 'device' && menuItem.itemId === device.item_id)) {
        continue;
      }

      const deviceFolder = new StorDeviceFolder(this.hwType, 'device', device.item_id);

      menuItem.children = await deviceFolder.getChildren();
      for (const deviceItem of menuItem.children) {
        if (deviceItem.subsystem !== 'vdc') {
          continue;
        }

        const siteFolder = new EcsVdcFolder(device.item_id);
        deviceItem.children = await siteFolder.getChildren();
        for (const siteItem of deviceItem.children) {
          if (siteItem.subsystem !== 'vdc-item' || siteItem.itemId !== vdcId) {
            continue;
          }

          const siteItemFolder = new EcsVdcitemFolder(vdcId);
          siteItem.children = await siteItemFolder.getChildren();
          if (!subsystem) {
            break;
          }

          for (const subsystemItem of siteItem.children) {
            if (subsystemItem.subsystem !== subsystem) {
              continue;
            }

            const subsystemLabel = subsystem.charAt(0).toUpperCase() + subsystem.slice(1);
            const subsystemFolder = new (<any>Menu)[`Ecs${subsystemLabel}Folder`](vdcId);
            subsystemItem.children = await subsystemFolder.getChildren();
            if (items) {
              for (const subsytemChild of subsystemItem.children) {
                if (subsytemChild.title !== 'Items') {
                  continue;
                }

                const itemsFolder = new (<any>Menu)[`Ecs${subsystemLabel}itemsFolder`](vdcId);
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

class EcsMetrics extends Metric {
  constructor(subsystem: string, metric: string) {
    super();
    this.metric = metric;
    const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.ECS, subsystem, metric);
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

abstract class EcsVdcItemPage extends EcsSingleItemPage {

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
    return (title: string, metric: string, ...data: Parameters<EcsMetrics['getGraph']>): Tab => {
      return {
        title,
        content: [
          {
            uuids,
            type: BOX_TYPE.FourGraphBox,
            aggregated,
            metrics: [new EcsMetrics(this.subsystem, metric).getGraph(...data)],
          } as FourGraphBox,
        ],
      };
    };
  }

  protected getMetricsByIds({ uuids }: Pick<FourGraphBox, 'uuids'>) {
    return (title: string, data: [metric: string, ...data: Parameters<EcsMetrics['getGraph']>][]): Tab => {
      return {
        title,
        content: [
          {
            uuids,
            type: BOX_TYPE.FourGraphBox,
            aggregated: false,
            metrics: data.map(([metric, ...rest]) => new EcsMetrics(this.subsystem, metric).getGraph(...rest))
          } as FourGraphBox,
        ],
      };
    };
  }
}

class EcsTabs extends EcsVdcItemPage {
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

class EcsVdcTabs extends EcsTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'vdc');
  }
}

class EcsNodeTabs extends EcsTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request, 'node');
  }
}

export class EcsVdcdataPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Data';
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

export class EcsVdctpsPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC TPS';
    this.singleMetricGraphs = [
      ['Sum', 'tps_rate', CHART_TYPE.area, true],
      ['Read', 'read_tps', CHART_TYPE.area, true],
      ['Write', 'write_tps', CHART_TYPE.area, true],
      ['Error', 'error_rate_tps', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write_tps', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.sum],
        ['read_tps', CHART_TYPE.line, false, 1, Color.metric.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class EcsVdcdiskPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Disk';
    this.singleMetricGraphs = [
      ['Sum', 'disk_data_rate', CHART_TYPE.area, true],
      ['Read', 'disk_read', CHART_TYPE.area, true],
      ['Write', 'disk_write', CHART_TYPE.area, true],
      ['Sum Geo', 'disk_geo_data_rate', CHART_TYPE.area, true],
      ['Read Geo', 'disk_geo_read', CHART_TYPE.area, true],
      ['Write Geo', 'disk_geo_write', CHART_TYPE.area, true],
      ['Sum User', 'disk_user_data_rate', CHART_TYPE.area, true],
      ['Read User', 'disk_user_read', CHART_TYPE.area, true],
      ['Write User', 'disk_user_write', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total ', [
        ['disk_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
      [4, 'Total Geo', [
        ['disk_geo_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_geo_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
      [8, 'Total User', [
        ['disk_user_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_user_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
    ];
  }
}

export class EcsVdccpuPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC CPU';
    this.singleMetricGraphs = [
      ['System', 'cpu_system', CHART_TYPE.line],
    ];
  }
}

export class EcsVdcmemoryPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Memory';
    this.singleMetricGraphs = [
      ['Memory', 'memory', CHART_TYPE.line],
      ['Used', 'memory_used', CHART_TYPE.area, true],
      ['Free', 'memory_free', CHART_TYPE.area, true],
    ];
  }
}

export class EcsVdclatencyPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Latency';
    this.singleMetricGraphs = [
      ['Average', 'resp_t', CHART_TYPE.line],
      ['Read', 'resp_t_r', CHART_TYPE.line],
      ['Write', 'resp_t_w', CHART_TYPE.line],
    ];
  }
}

export class EcsVdcnetworkPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Network';
    this.singleMetricGraphs = [
      ['Sum', 'network_rate', CHART_TYPE.area, true],
      ['Out', 'network_tx', CHART_TYPE.area, true],
      ['In', 'network_rx', CHART_TYPE.area, true],
      ['Total Utilization', 'network_util', CHART_TYPE.line],
      ['Out Utilization', 'network_util_tx', CHART_TYPE.line],
      ['In Utilization', 'network_util_rx', CHART_TYPE.line],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['network_tx', CHART_TYPE.line, false, -1, Color.metric.network.throughput.write, METRIC_AGGREGATE.sum],
        ['network_rx', CHART_TYPE.line, false, 1, Color.metric.network.throughput.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class EcsVdccapacityPage extends EcsVdcTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'VDC Capacity';
    this.singleMetricGraphs = [
      ['Used', 'capacity_used', CHART_TYPE.area, true],
      ['Used %', 'capacity_used_percent', CHART_TYPE.line],
    ];
    this.multipleMetricGraphs = [
      [0, 'Capacity', [
        ['capacity_total', CHART_TYPE.line, false, 0, Color.metric.data.capacity.total, METRIC_AGGREGATE.sum],
        ['capacity_used', CHART_TYPE.area, true, 1, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum],
        ['capacity_free', CHART_TYPE.area, true, 2, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum],
      ]]
    ];
  }
}

export class EcsNodedataPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node Data';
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

export class EcsNodediskPage extends EcsNodeTabs {
  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node Disk';
    this.singleMetricGraphs = [
      ['Sum', 'disk_data_rate', CHART_TYPE.area, true],
      ['Read', 'disk_read', CHART_TYPE.area, true],
      ['Write', 'disk_write', CHART_TYPE.area, true],
      ['Sum Geo', 'disk_geo_data_rate', CHART_TYPE.area, true],
      ['Read Geo', 'disk_geo_read', CHART_TYPE.area, true],
      ['Write Geo', 'disk_geo_write', CHART_TYPE.area, true],
      ['Sum User', 'disk_user_data_rate', CHART_TYPE.area, true],
      ['Read User', 'disk_user_read', CHART_TYPE.area, true],
      ['Write User', 'disk_user_write', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total ', [
        ['disk_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
      [4, 'Total Geo', [
        ['disk_geo_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_geo_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
      [8, 'Total User', [
        ['disk_user_write', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write, METRIC_AGGREGATE.sum],
        ['disk_user_read', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read, METRIC_AGGREGATE.sum]
      ]],
    ];
  }
}

export class EcsNodetpsPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node TPS';
    this.singleMetricGraphs = [
      ['Sum', 'tps_rate', CHART_TYPE.area, true],
      ['Read', 'read_tps', CHART_TYPE.area, true],
      ['Write', 'write_tps', CHART_TYPE.area, true],
      ['Error', 'error_rate_tps', CHART_TYPE.area, true],
    ];
    this.multipleMetricGraphs = [
      [0, 'Total', [
        ['write_tps', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.sum],
        ['read_tps', CHART_TYPE.line, false, 1, Color.metric.read, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class EcsNodecpuPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node CPU';
    this.singleMetricGraphs = [
      ['System', 'cpu_system', CHART_TYPE.line],
    ];
  }
}

export class EcsNodememoryPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node Memory';
    this.singleMetricGraphs = [
      ['Memory', 'memory', CHART_TYPE.line],
      ['Used', 'memory_used', CHART_TYPE.area, true],
      ['Free', 'memory_free', CHART_TYPE.area, true],
    ];
  }
}

export class EcsNodelatencyPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node Latency';
    this.singleMetricGraphs = [
      ['Average', 'resp_t', CHART_TYPE.line],
      ['Read', 'resp_t_r', CHART_TYPE.line],
      ['Write', 'resp_t_w', CHART_TYPE.line],
    ];
  }
}

export class EcsNodenetworkPage extends EcsNodeTabs {

  constructor(itemId: string, request: Request) {
    super(itemId, request);

    this.pageTitle = 'Node Network';
    this.singleMetricGraphs = [
      ['Total', 'network_rate', CHART_TYPE.area, true],
      ['Out', 'network_tx', CHART_TYPE.area, true],
      ['In', 'network_rx', CHART_TYPE.area, true],
      ['Total Utilization', 'network_util', CHART_TYPE.line],
      ['Out Utilization', 'network_util_tx', CHART_TYPE.line],
      ['In Utilization', 'network_util_rx', CHART_TYPE.line],
    ];
  }
}

class SubsystemItemPage extends EcsVdcItemPage {

  singleMetricGraphs: Parameters<ReturnType<typeof this.getMetricByIds>>[];
  multipleMetricGraphs?: [tabPosition: number, ...data: Parameters<ReturnType<typeof this.getMetricsByIds>>][];

  async getPage() {

    const tabs: Tab[] = [];
    if (this.subsystem == 'vdc') {
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary)
        tabs.push(summary);
    }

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

export class EcsVdcPage extends SubsystemItemPage {

  constructor(itemId: string, request: Request) {
    super(itemId, request, 'vdc');

    this.singleMetricGraphs = [
      ['TPS', 'tps_rate', CHART_TYPE.line],
      ['TPS Read', 'read_tps', CHART_TYPE.line],
      ['TPS Write', 'write_tps', CHART_TYPE.line],
      ['TPS Error', 'error_rate_tps', CHART_TYPE.line],
      ['System', 'cpu_system', CHART_TYPE.line],
      ['Data', 'data_rate', CHART_TYPE.line],
      ['Read', 'read', CHART_TYPE.line],
      ['Write', 'write', CHART_TYPE.line],
      ['Disk Data', 'disk_data_rate', CHART_TYPE.line],
      ['Disk Read', 'disk_read', CHART_TYPE.line],
      ['Disk Write', 'disk_write', CHART_TYPE.line],
      ['Disk Geo Data', 'disk_geo_data_rate', CHART_TYPE.line],
      ['Disk Geo Read', 'disk_geo_read', CHART_TYPE.line],
      ['Disk Geo Write', 'disk_geo_write', CHART_TYPE.line],
      ['Disk User Data', 'disk_user_data_rate', CHART_TYPE.line],
      ['Disk User Read', 'disk_user_read', CHART_TYPE.line],
      ['Disk User Write', 'disk_user_write', CHART_TYPE.line],
      ['Latency', 'resp_t', CHART_TYPE.line],
      ['Latency Read', 'resp_t_r', CHART_TYPE.line],
      ['Latency Write', 'resp_t_w', CHART_TYPE.line],
      ['Memory Util', 'memory', CHART_TYPE.line],
      ['Net', 'network_rate', CHART_TYPE.line],
      ['Net Out', 'network_tx', CHART_TYPE.line],
      ['Net In', 'network_rx', CHART_TYPE.line],
      ['Net Utilization', 'network_util', CHART_TYPE.line],
      ['Net Out Utilization', 'network_util_tx', CHART_TYPE.line],
      ['Net In Utilization', 'network_util_rx', CHART_TYPE.line],
      ['Used', 'capacity_used', CHART_TYPE.area, true],
      ['Used %', 'capacity_used_percent', CHART_TYPE.line],
    ];
    this.multipleMetricGraphs = [
      [18, 'Memory', [
        ['memory_used', CHART_TYPE.area, true, 0, Color.metric.memory.used, METRIC_AGGREGATE.sum],
        ['memory_free', CHART_TYPE.area, true, 1, Color.metric.memory.free, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

export class EcsNodePage extends SubsystemItemPage {

  constructor(itemId: string, request: Request) {
    super(itemId, request, 'node');

    this.singleMetricGraphs = [
      ['TPS', 'tps_rate', CHART_TYPE.line],
      ['TPS Read', 'read_tps', CHART_TYPE.line],
      ['TPS Write', 'write_tps', CHART_TYPE.line],
      ['TPS Error', 'error_rate_tps', CHART_TYPE.line],
      ['System', 'cpu_system', CHART_TYPE.line],
      ['Data', 'data_rate', CHART_TYPE.line],
      ['Read', 'read', CHART_TYPE.line],
      ['Write', 'write', CHART_TYPE.line],
      ['Disk Data', 'disk_data_rate', CHART_TYPE.line],
      ['Disk Read', 'disk_read', CHART_TYPE.line],
      ['Disk Write', 'disk_write', CHART_TYPE.line],
      ['Disk Geo data', 'disk_geo_data_rate', CHART_TYPE.line],
      ['Disk Geo read', 'disk_geo_read', CHART_TYPE.line],
      ['Disk Geo write', 'disk_geo_write', CHART_TYPE.line],
      ['Disk User data', 'disk_user_data_rate', CHART_TYPE.line],
      ['Disk User read', 'disk_user_read', CHART_TYPE.line],
      ['Disk User write', 'disk_user_write', CHART_TYPE.line],
      ['Latency', 'resp_t', CHART_TYPE.line],
      ['Latency Read', 'resp_t_r', CHART_TYPE.line],
      ['Latency Write', 'resp_t_w', CHART_TYPE.line],
      ['Memory Util', 'memory', CHART_TYPE.line],
      ['Net', 'network_rate', CHART_TYPE.line],
      ['Net Out', 'network_tx', CHART_TYPE.line],
      ['Net In', 'network_rx', CHART_TYPE.line],
      ['Net Utilization', 'network_util', CHART_TYPE.line],
      ['Net Out Utilization', 'network_util_tx', CHART_TYPE.line],
      ['Net In Utilization', 'network_util_rx', CHART_TYPE.line],
    ];
    this.multipleMetricGraphs = [
      [18, 'Memory', [
        ['memory_used', CHART_TYPE.area, true, 0, Color.metric.memory.used, METRIC_AGGREGATE.sum],
        ['memory_free', CHART_TYPE.area, true, 1, Color.metric.memory.free, METRIC_AGGREGATE.sum]
      ]]
    ];
  }
}

type CapMetrics = Record<'total' | 'used' | 'free', string>;
export class EcsConfigurationPage extends EcsPage {
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  async getPage() {
    const tabs: Tab[] = [];

    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'conf',
      }
    });

    // custom table alerts
    const vdcTable = new Table()
      .addHeader({ value: 'Alias' })
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'Serial' });

    // custom table vdc status
    const nodeTable = new Table()
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'VDC' })
      .addHeader({ value: 'IP' })
      .addHeader({ value: 'Version' });

    // custom table replication groups
    const replicationGroups = new Table()
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'VDC' })
      .addHeader({ value: 'Type' })
      .addHeader({ value: 'Target' });

    interface Vdc {
      id: string;
      name: string;
    }

    type ConfigurationData = {
      vdc: Record<'alias' | 'name' | 'id' | 'serial', string>[],
      node: Record<'name' | 'id' | 'vdc' | 'vdc_id' | 'host' | 'version', string>[],
      rg: Record<'id' | 'name' | 'type' | 'target' | 'target_id' | 'vdcs', string>[],
    };

    if (itemProperties) {
      for (const items of itemProperties) {
        const data: ConfigurationData = (JSON.parse(items.property_value));
        if (data.vdc) {
          for (const row of data.vdc) {
            vdcTable.addRow([
              { order: 0, value: row.alias, url: URL.generate(this.hwType, 'vdc', row.id) },
              { order: 1, value: row.name },
              { order: 2, value: row.serial },
            ]);
          }
        } else {
          vdcTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
          ]);
        }

        if (data.node) {
          for (const row of data.node) {
            nodeTable.addRow([
              { order: 0, value: row.name, url: URL.generate(this.hwType, 'node', row.id) },
              { order: 1, value: row.vdc, url: URL.generate(this.hwType, 'vdc', row.vdc_id) },
              { order: 2, value: row.host },
              { order: 3, value: row.version },
            ]);
          }
        } else {
          nodeTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
          ]);
        }

        if (data.rg) {
          for (const row of data.rg) {
            const vdcWithUrl: Record<'value' | 'url', string[]> = { value: [], url: [] };
            (JSON.parse(row.vdcs) as Vdc[]).forEach(vdc => {
              vdcWithUrl.value.push(vdc.name);
              vdcWithUrl.url.push(URL.generate(this.hwType, 'vdc', vdc.id));
            });

            replicationGroups.addRow([
              { order: 0, value: row.name, url: URL.generate(this.hwType, 'replication_group', row.id) },
              { order: 1, ...vdcWithUrl },
              { order: 2, value: row.type },
              { order: 3, value: row.target || '-', url: row.target_id ? URL.generate(this.hwType, 'vdc', row.target_id) : '-' },
            ]);
          }
        } else {
          replicationGroups.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
          ]);
        }
      }
    }

    tabs.push({
      title: 'Configuration',
      content: [
        makeHeader('VDC'),
        vdcTable.generateBox(),
        makeHeader('Node'),
        nodeTable.generateBox(),
        makeHeader('Replication Group'),
        replicationGroups.generateBox(),
      ],
    });

    this.page = new Page("Configuration", tabs);

    return this.page;
  }
}


export class EcsCapacityPage extends EcsPage {

  async getPage() {
    const tabs: Tab[] = [];
    const subsystems: [subsystem: string, tabTitle: string, metrics: CapMetrics][] = [
      ['vdc', 'VDC', {
        total: 'capacity_total',
        used: 'capacity_used',
        free: 'capacity_free',
      }],
      ['namespace', 'Namespace', {
        total: 'hard_quota',
        used: 'size',
        free: 'capacity_free',
      }],
      ['bucket', 'Bucket', {
        total: 'hard_quota',
        used: 'size',
        free: 'capacity_free',
      }],
    ];

    for (const [subsystem, tabTitle, metrics] of subsystems) {
      const items = await this.objectItemsRepository.find({
        where: {
          hw_type: HwTypeKey.ECS,
          subsystem,
          parents: {
            parent: this.itemId
          },
        }, relations: {
          parents: true
        }
      });

        tabs.push({
          title: tabTitle,
          content: await new CapacityTableBuilder(`ecs-${subsystem}`, subsystem, this.request)
            .setItemLabel(tabTitle)
            .addItems(items.map(it => it.item_id))
            .addMetric(metrics.total, "Total")
            .addMetric(metrics.used, "Used")
            .addMetric(metrics.free, "Free")
            .addUsed({ total: metrics.total, used: metrics.used })
            .addTotal()
            .addPrediction(subsystem != 'vdc', metrics.used, metrics.total)
            .addUrl()
            .generateContentWithPredictions(),
        });
    };

    this.page = new Page("Capcity", tabs);
    return this.page;
  }
}

export class EcsCapacityvdcPage extends EcsSingleItemPage {

  async getPage() {
    const items = await this.objectItemsRepository.find({
      where: {
        item_id: this.itemId
      }
    });

    this.page = new Page("Capcity", [{
      title: 'VDC',
      content:
        await new CapacityTableBuilder("ecs-vdc", "vdc", this.request)
          .setItemLabel("VDC")
          .addItems(items.map(it => it.item_id))
          .addDefaultMetrics()
          .addUsed()
          .addPrediction()
          .addUrl()
          .generateContentWithPredictions()
      ,
    }]);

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

export class EcsHealthstatusPage extends StorHealthstatusPage {

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];

    const hs = new HealthStatus().setAcl(this.request);
    const healthStatusBox = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
    // const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

    // // custom table
    // const vdcTable = new Table()
    //   .addHeader({ value: 'Name' })
    //   .addHeader({ value: 'Status' });

    // type HealthStatusData = {
    //   name: string;
    //   status: "ok" | "error"
    // };

    // if (itemProperties) {
    //   for (const items of itemProperties) {
    //     //console.log(items);
    //     const data: HealthStatusData[] = (JSON.parse(items.property_value));
    //     if (data) {
    //       for (const row of data) {
    //         vdcTable.addRow([
    //           { order: 0, value: row.name },
    //           { order: 1, value: row.status },
    //         ]);
    //       }
    //     } else {
    //       vdcTable.addRow([
    //         { order: 0, value: '-' },
    //         { order: 1, value: '-' },
    //       ]);
    //     }
    //   }
    // }

    // add status
    const subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId); // health status table with device status

    tabs.push({
      title: 'Health Status',
      content: [
        await healthStatusBox,
        makeHeader("VDC"),
        ({
          ...subsystemsHealthStatusBox,
          rows: subsystemsHealthStatusBox.rows.filter(row => row[1].value[0] === 'vdc'),
          header: [...subsystemsHealthStatusBox.header.slice(0, 1), ...subsystemsHealthStatusBox.header.slice(2, subsystemsHealthStatusBox.header.length - 1)]
        } as TableBox),
        // vdcTable.generateBox()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class EcsConfigurationvdcPage extends EcsSingleItemPage {
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  async getPage() {
    const tabs: Tab[] = [];

    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'conf',
      }
    });

    // custom table vdc names
    const vdcTable = new Table();

    // custom table node mapping
    const nodeTable = new Table()
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'IP' })
      .addHeader({ value: 'Version' });

    const vdcKeys = ['Alias', 'Name', 'Serial'] as const;

    type HealthStatusData = {
      vdc: Record<typeof vdcKeys[number], string>,
      node: Record<'id' | 'name' | 'host' | 'version', string>[],
    };

    if (itemProperties) {
      for (const items of itemProperties) {
        const data: HealthStatusData = (JSON.parse(items.property_value));

        if (data.vdc) {
          const row: ITableColumn[] = [];
          vdcKeys.forEach(key => {
            vdcTable.addHeader({ value: key });
            row.push({ order: 0, value: data.vdc[key] || '-' });
          });

          vdcTable.addRow(row);
        }

        if (data.node) {
          for (const row of data.node) {
            nodeTable.addRow([
              { order: 0, value: row.name, url: URL.generate(this.hwType, 'node', row.id) },
              { order: 1, value: row.host },
              { order: 2, value: row.version },
            ]);
          }
        } else {
          nodeTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
          ]);
        }
      }
    }

    tabs.push({
      title: 'Configuration',
      content: [
        vdcTable.generatePivotBox(),
        makeHeader('Node'),
        nodeTable.generateBox(),
      ],
    });

    this.page = new Page("VDC Configuration", tabs);

    return this.page;
  }
}

export class EcsHealthstatusvdcPage extends EcsSingleItemPage {
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  async getPage() {
    const tabs: Tab[] = [];

    const hs = new HealthStatus().setAcl(this.request);
    const healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId,
        property_name: 'hs',
      }
    });

    // custom table alerts
    const alertsTable = new Table()
      .addHeader({ value: 'Level' })
      .addHeader({ value: 'ID' })
      .addHeader({ value: 'Data' })
      .addHeader({ value: 'Description' });

    // custom table vdc status
    const vdcTable = new Table();

    const vdcHsKeys = ['maintenance disks', 'bad disks', 'maintenance nodes', 'critical alerts', 'bad nodes', 'error alerts', 'warning alerts'] as const;

    type HealthStatusData = {
      hs: Record<typeof vdcHsKeys[number], string>,
      alerts: Record<'id' | 'alertSeverity' | 'alertText' | 'alertTime', string>[]
    };

    if (itemProperties) {
      for (const items of itemProperties) {
        const data: HealthStatusData = (JSON.parse(items.property_value));

        if (data.alerts) {
          for (const row of data.alerts) {
            alertsTable.addRow([
              { order: 0, value: row.alertSeverity },
              { order: 1, value: row.id },
              { order: 2, value: row.alertTime },
              { order: 3, value: row.alertText },
            ]);
          }
        } else {
          alertsTable.addRow([
            { order: 0, value: '-' },
            { order: 1, value: '-' },
            { order: 2, value: '-' },
            { order: 3, value: '-' },
          ]);
        }

        if (data.hs) {
          const row: ITableColumn[] = [];
          vdcHsKeys.forEach(key => {
            vdcTable.addHeader({ value: key });
            row.push({ order: 0, value: +data.hs[key] });
          });

          vdcTable.addRow(row);
        }
      }
    }

    tabs.push({
      title: 'Health Status',
      content: [
        await healthStatus,
        makeHeader('VDC state'),
        vdcTable.generatePivotBox(),
        makeHeader('Alerts'),
        alertsTable.generateBox(),
      ],
    });

    this.page = new Page("VDC Health Status", tabs);

    return this.page;
  }
}