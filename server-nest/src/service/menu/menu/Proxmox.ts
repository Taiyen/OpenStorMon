import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, HeatmapBox, HeatmapContent, HtmlTextBox, Metric, MetricAggregate, Page, SunburstBox, SunburstItem, Tab, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { LinuxMetrics, LinuxOldMetrics } from './Linux';
import { WindowsMetrics } from './Windows';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Item } from '@xormon/service/configuration/Item';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { Metric as MetricService } from '@xormon/service/metrics/Metric';
import { MetricsWrapper as MetricClass, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { In, Not } from 'typeorm';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { HealthStatus } from './HealthStatus';
import { Heatmap } from './Heatmap';
import { Mapping, MappingType } from './Mapping';
import { Overview } from './Overview';
import { ITableColumn, Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { GraphBuilder } from './GraphBuilder';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { TopInterval } from '@xormon/common/reportItem.dto';
import { MPDefault, TabFactory } from "@xormon/service/menu/menu/TabFactory";
import { Topology } from "./Topology";
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";
import { CapacityTableBuilder } from "./CapacityTableBuilder";

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};

const cpu_psi_help = {
  url: "https://xormon.com/Linux-pressure.php",
  text: "How it works?",
};

const createProxmoxSnapshotTable = async (
  properties: ItemProperty[],
  showItem: boolean = false,
  itemType: 'vm' | 'lxc' = 'vm',
): Promise<TableBox> => {
  try {
    let snapshotTable = new Table();

    if (showItem) {
      snapshotTable.addHeader({ value: itemType === 'vm' ? 'VM' : 'LXC' });
      snapshotTable.addHeader({ value: 'Cluster' });
      snapshotTable.addHeader({ value: 'Node' });
    }

    snapshotTable
      .addHeader({ value: 'Snapshot' })
      .addHeader({ value: 'Created', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Includes RAM' })
      .addHeader({ value: 'Parent' })
      .addHeader({ value: 'Description' });

    let mappedItems: { [item_id: string]: ObjectItem; } = {};
    if (showItem) {
      const items = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: HwTypeKey.PROXMOX,
          subsystem: itemType,
        },
        relations: {
          parents: {
            _parent: true,
          },
        },
      });

      for (const item of items) {
        mappedItems[item.item_id] = item;
      }
    }

    for (const property of properties) {
      let snapshots: {
        [name: string]: {
          name: string;
          description: string;
          snaptime: number;
          vmstate: number;
          parent: string;
        };
      } = JSON.parse(property.property_value);

      for (const name in snapshots) {
        const snapshot = snapshots[name];
        let row: ITableColumn[] = [];
        let iNext = 0;

        if (showItem) {
          if (mappedItems[property.item_id]) {
            const cluster = mappedItems[property.item_id].parents.find(
              p => p?._parent?.subsystem === 'cluster'
            )?._parent;
            const node = mappedItems[property.item_id].parents.find(
              p => p?._parent?.subsystem === 'node'
            )?._parent;

            row.push({
              order: 0,
              value: mappedItems[property.item_id].label,
              url: URL.generate('proxmox', itemType, property.item_id),
            });
            row.push({
              order: 1,
              value: cluster ? cluster.label : '',
              url: cluster ? URL.generate('proxmox', 'cluster', cluster.item_id) : undefined,
            });
            row.push({
              order: 2,
              value: node ? node.label : '',
              url: node ? URL.generate('proxmox', 'node', node.item_id) : undefined,
            });
          } else {
            row.push({ order: 0, value: 'Unknown (' + property.item_id + ')' });
            row.push({ order: 1, value: '' });
            row.push({ order: 2, value: '' });
          }
          iNext = 3;
        }

        row.push(
          { order: iNext, value: snapshot.name },
          { order: iNext + 1, value: snapshot.snaptime },
          { order: iNext + 2, value: snapshot.vmstate ? 'Yes' : 'No' },
          { order: iNext + 3, value: snapshot.parent },
          { order: iNext + 4, value: snapshot.description },
        );

        snapshotTable.addRow(row);
      }
    }

    snapshotTable.sortByIndex(showItem ? 4 : 1);
    if (showItem) {
      snapshotTable.sortByIndex(0, undefined, true);
    }

    return snapshotTable.generateBox();
  } catch (e) {
    console.error('[ProxmoxSnapshotTable]:', e);
    return null;
  }
};

// menu folders
export class ProxmoxFolder extends AbstractFolder {
  hwType: string = 'proxmox';
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getChildren(): Promise<Array<MenuItem>> {
    return null;
  }
}

export class ProxmoxSubsystemFolder extends ProxmoxFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class ProxmoxRootFolder extends ProxmoxFolder {
  // pages: Heatmap, Configuration
  // subsystems: cluster (folders)
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    //menuItems.push(new MenuLink('Health status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ProxmoxClusterFolder));
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ProxmoxClusterFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxClusterFolder extends ProxmoxSubsystemFolder {
  subsystem: string = 'cluster';
  isParentId: boolean = true;

  // pages: Node Totals, VM Totals, LXC Totals, Storage Totals
  // subsystems: Node (folder_items), VM (folder_items), LXC (folder_items), Storage (folder_items)
  async getChildren() {
    let menuItems = [];

    //menuItems.push(new MenuLink('Health status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status'));

    let subsystems = ['Node', 'VM', 'LXC', 'Storage'];
    let subsystemFolders = {
      "Node": ProxmoxNodeFolder,
      "VM": ProxmoxVmFolder,
      "LXC": ProxmoxLxcFolder,
      "Storage": ProxmoxStorageFolder
    };

    for (let childSubsystem of subsystems) {
      let childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        menuItems.push(
          new MenuLink(
            childSubsystem + ' Totals',
            this.hwType + '/' + this.subsystem + '-' + childSubsystem.toLowerCase() + '-totals' + '?item_id=' + this.itemId,
            childSubsystem.toLowerCase() + '-totals',
            this.itemId,
            childSubsystem === 'Node' ? true : undefined
          )
        );
      }
    }

    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology?item_id=' + this.itemId, 'topology', this.itemId));

    for (let childSubsystem of subsystems) {
      let childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, subsystemFolders[childSubsystem]));
      }
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let childSubsystem = 'VM';
    let childSubsystemItems = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: childSubsystem.toLowerCase(),
    });
    if (childSubsystemItems !== null) {
      let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
      menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, ProxmoxVmFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxChildSubsystemFolder extends ProxmoxSubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId ? this.itemId.toString() : null
        }
      }
    });

    items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const item of items) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId ? this.itemId.toString() : null
        }
      }
    });

    items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const item of items) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxNodeFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'node';
}

export class ProxmoxVmFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'vm';
}

export class ProxmoxLxcFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'lxc';
}

export class ProxmoxStorageFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'storage';
}

export class ProxmoxMetric extends Metric {
  constructor(metric: string, type: ChartType, stacked?: boolean, order?: number) {
    super();
    this.metric = metric;
    this.type = type;
    this.stacked = stacked ? stacked : false;
    this.order = order ? order : 0;
  }
}

// pages
export class ProxmoxMetrics {
  static Metric = class extends Metric {
    subsystem: string;
    init() {
      const metric = MetricClass.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  static AggrMetric = class extends ProxmoxMetrics.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.items;
  };

  // VM
  static VmCpuAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent";
    order: number = 0;
  };

  static VmCpuMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent";
    order: number = 0;
    color = Color.metric.cpu.used;
  };

  static VmCpuMaxMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent_max";
    order: number = 1;
    color = Color.metric.cpu.total;
  };

  static VmCpuCoresMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_cores";
    order: number = 0;
    color = Color.metric.cpu.used;
  };

  static VmMaxCpuCoresMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "maxcpu";
    order: number = 1;
    color = Color.metric.cpu.total;
  };

  static VmCpuCoresAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "cpu_utilization_cores";
    order: number = 0;
  };

  static VmMemusedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "mem";
    order: number = 0;
  };

  static VmMemfreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memfree";
    order: number = 0;
  };

  static VmMemMetric = class extends ProxmoxMetrics.Metric {
    type: ChartType = CHART_TYPE.area;
    subsystem: string = "vm";
    stacked: boolean = true;
    metric: string = "mem";
    color: string = Color.metric.memory.used;
    order: number = 0;
  };

  static VmMemFreeMetric = class extends ProxmoxMetrics.Metric {
    type: ChartType = CHART_TYPE.area;
    subsystem: string = "vm";
    stacked: boolean = true;
    metric: string = "memfree";
    color: string = Color.metric.memory.free;
    order: number = 1;
  };

  static VmMaxmemMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "maxmem";
    color: string = Color.metric.memory.total;
    order: number = 2;
  };

  static VmMemhostMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "memhost";
    color: string = Color.palette.orange;
    order: number = 3;
  };

  static VmMemhostAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "memhost";
    order: number = 3;
  };

  static VmMemUtilHostMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    color: string = Color.metric.memory.used;
    order: number = 0;
  };

  static VmMemUtilHostAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    order: number = 0;
  };

  static VmDiskreadAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "diskread";
    order: number = -1;
  };

  static VmDiskreadMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "diskread";
    order: number = -1;
    color = Color.metric.data.throughput.read;
  };

  static VmDiskwriteAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "diskwrite";
    order: number = 0;
  };

  static VmDiskwriteMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "diskwrite";
    order: number = 0;
    color = Color.metric.data.throughput.write;
  };

  static VmNetinAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netin";
    order: number = -1;
  };

  static VmNetinMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netin";
    order: number = -1;
    color = Color.metric.network.throughput.read;
  };

  static VmNetoutAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netout";
    order: number = 0;
  };

  static VmNetoutMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netout";
    order: number = 0;
    color = Color.metric.network.throughput.write;
  };


  static VmPsiCPUFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_full";
    order: number = 0;
  };

  static VmPsiCPUSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_some";
    order: number = 1;
  };

  static VmPsiIOFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_full";
    order: number = 0;
  };

  static VmPsiIOSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_some";
    order: number = 1;
  };

  static VmPsiMemoryFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_full";
    order: number = 0;
  };

  static VmPsiMemorySomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_some";
    order: number = 1;
  };

  static VmSnapshotCountMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "vm";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "snapshot_count";
    order: number = 0;
    color = Color.metric.primary;
  };

  // LXC

  static LxcCpuAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu";
    order: number = 0;
  };
  static LxcCpuCoresAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpucores";
    order: number = 0;
  };
  static LxcCpuCoresMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpucores";
    order: number = 0;
  };

  static LxcCpuMaxMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "maxcpu";
    order: number = 0;
  };

  static LxcCpuMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu";
    order: number = 0;
  };

  static LxcMemusedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "mem";
    order: number = 0;
  };

  static LxcMemfreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memfree";
    order: number = 0;
  };

  static LxcMemMetric = class extends ProxmoxMetrics.Metric {
    type: ChartType = CHART_TYPE.area;
    subsystem: string = "lxc";
    stacked: boolean = true;
    metric: string = "mem";
    order: number = 0;
  };

  static LxcMaxmemMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "maxmem";
    order: number = 1;
  };

  static LxcMemFreeMetric = class extends ProxmoxMetrics.Metric {
    type: ChartType = CHART_TYPE.area;
    subsystem: string = "vm";
    stacked: boolean = true;
    metric: string = "memfree";
    color: string = Color.metric.memory.free;
    order: number = 1;
  };

  static LxcMemUtilHostMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    color: string = Color.metric.memory.used;
    order: number = 0;
  };

  static LxcMemUtilHostAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    order: number = 0;
  };

  static LxcDiskreadAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "diskread";
    order: number = -1;
  };

  static LxcDiskreadMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "diskread";
    order: number = -1;
  };

  static LxcDiskwriteAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "diskwrite";
    order: number = 0;
  };

  static LxcDiskwriteMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "diskwrite";
    order: number = 0;
  };

  static LxcNetinAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netin";
    order: number = -1;
  };

  static LxcNetinMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netin";
    order: number = -1;
  };

  static LxcNetoutAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netout";
    order: number = 0;
  };

  static LxcNetoutMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netout";
    order: number = 0;
  };

  static LxcPsiCPUFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_full";
    order: number = 0;
  };

  static LxcPsiCPUSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_some";
    order: number = 1;
  };

  static LxcPsiIOFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_full";
    order: number = 0;
  };

  static LxcPsiIOSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_some";
    order: number = 1;
  };

  static LxcPsiMemoryFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_full";
    order: number = 0;
  };

  static LxcPsiMemorySomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_some";
    order: number = 1;
  };

  static LxcSnapshotCountMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "lxc";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "snapshot_count";
    order: number = 0;
    color = Color.metric.primary;
  };

  // Node

  static NodeCpuMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent";
    order: number = 0;
    color = Color.metric.cpu.used;
  };

  static NodeCpuMaxMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent_max";
    order: number = 1;
    color = Color.metric.cpu.total;
  };

  static NodeCpuCoresMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_cores";
    order: number = 0;
    // pridavam
    color = Color.metric.cpu.used;
  };

  static NodeMaxCpuCoresMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "maxcpu";
    order: number = 0;
    color: string = Color.metric.cpu.total;
  };

  static NodeCpuAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "cpu_utilization_percent";
    order: number = 0;
  };

  static NodeCpuCoresAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "cpu_utilization_cores";
    order: number = 0;
  };

  static NodeMemtotalMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "memtotal";
    color: string = Color.metric.memory.total;
    order: number = 1;
  };

  static NodeMemusedMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memused";
    color: string = Color.metric.memory.used;
    order: number = 0;
  };

  static NodeMemfreeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memfree";
    color: string = Color.metric.memory.free;
    order: number = 1;
  };

  static NodeMemusedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memused";
    order: number = 0;
  };

  static NodeMemfreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "memfree";
    order: number = 0;
  };

  static NodeMemsharedMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "memshared";
    color: string = Color.palette.blue;
    order: number = 2;
  };

  static NodeMemsharedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "memshared";
    order: number = 2;
  };

  static NodeArcsizeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "arcsize";
    color: string = Color.palette.orange;
    order: number = 3;
  };

  static NodeArcsizeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "arcsize";
    order: number = 3;
  };

  static NodeMemUtilHostMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    color: string = Color.metric.memory.used;
    order: number = 0;
  };

  static NodeMemUtilHostAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "mem_util_host";
    order: number = 0;
  };

  static NodeSwapUtilMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "swap_util";
    color: string = Color.metric.swap.used;
    order: number = 1;
  };

  static NodeSwapUtilAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "swap_util";
    order: number = 1;
  };

  static NodeSwaptotalMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "swaptotal";
    color: string = Color.metric.swap.total;
    order: number = 1;
  };

  static NodeSwapusedMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "swapused";
    color: string = Color.metric.swap.used;
    order: number = 0;
  };

  static NodeSwapfreeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "swapfree";
    color: string = Color.metric.swap.free;
    order: number = 0;
  };

  static NodeSwapusedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "swapused";
    order: number = 0;
  };

  static NodeSwapfreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "swapfree";
    order: number = 0;
  };

  static NodeIowaitMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "iowait";
    order: number = 0;
    color: string = Color.metric.primary;
  };

  static NodeIowaitAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "iowait";
    order: number = 0;
  };

  static NodeNetinMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netin";
    order: number = -1;
    color: string = Color.metric.network.throughput.read;
  };

  static NodeNetinAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netin";
    order: number = -1;
  };

  static NodeNetoutMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "netout";
    order: number = 0;
    color: string = Color.metric.network.throughput.write;
  };

  static NodeNetoutAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "netout";
    order: number = 0;
  };

  static NodeRoottotalMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "roottotal";
    color: string = Color.metric.data.capacity.total;
    order: number = 2;
  };

  static NodeRootusedMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "rootused";
    color: string = Color.metric.data.capacity.used;
    order: number = 0;
  };

  static NodeRootfreeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "rootfree";
    color: string = Color.metric.data.capacity.free;
    order: number = 1;
  };

  static NodeRootusedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "rootused";
    order: number = 0;
  };

  static NodeRootfreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "rootfree";
    order: number = 0;
  };

  static NodeRootusedPercentMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "rootused_percent";
    color: string = Color.metric.data.capacity.used;
    order: number = 3;
  };

  static NodeRootusedPercentAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "rootused_percent";
    order: number = 0;
  };

  static NodePsiCPUFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_full";
    order: number = 0;
  };

  static NodePsiCPUSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_cpu_some";
    order: number = 1;
  };

  static NodePsiIOFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_full";
    order: number = 0;
  };

  static NodePsiIOSomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_io_some";
    order: number = 1;
  };

  static NodePsiMemoryFullMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_full";
    order: number = 0;
  };

  static NodePsiMemorySomeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "node";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "psi_memory_some";
    order: number = 1;
  };


  // Storage

  static StorageTotalMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "total";
    color: string = Color.metric.data.capacity.total;
    order: number = 2;
  };

  static StorageUsedMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "used";
    color: string = Color.metric.data.capacity.used;
    order: number = 0;
  };

  static StorageFreeMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "free";
    color: string = Color.metric.data.capacity.free;
    order: number = 1;
  };

  static StorageUsedAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "used";
    order: number = 0;
  };

  static StorageFreeAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = "free";
    order: number = 0;
  };

  static StorageUsedPercentMetric = class extends ProxmoxMetrics.Metric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "used_percent";
    color: string = Color.metric.data.capacity.used;
    order: number = 3;
  };

  static StorageUsedPercentAggrMetric = class extends ProxmoxMetrics.AggrMetric {
    subsystem: string = "storage";
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = "used_percent";
    order: number = 0;
  };
}

export class ProxmoxPage extends AbstractPage {
  hwType: string = 'proxmox';
  page: Page;
  withItemId: boolean = true;
  rootFolder: Newable<AbstractFolder> = ProxmoxRootFolder;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

}

export class ProxmoxTotalsPage extends ProxmoxPage {
  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class ProxmoxTopologyPage extends ProxmoxPage {
  title: string = 'Topology';

  async getPage() {
    let title = 'Topology';
    let tabs: Tab[] = [];

    const item = this.itemId
      ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId })
      : undefined;
    const topologyTab = await Topology.getTopologyRequestTab(this.hwType, item?.subsystem, this.itemId);

    tabs.push(topologyTab);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxHeatmapPage extends ProxmoxPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    const nodeHeatmap = await new Heatmap('proxmox', 'node', true).virtHeatmapBox(this.request);
    await applyAgentHeatmapOverride(nodeHeatmap);
    tabs.push({
      title: 'Node',
      content: Object.values(nodeHeatmap),
    });

    // Node table
    let nodeTable = new Table()
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let nodes = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'node'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    nodes = await ACLCheck.filterObjectItemsWithRequest(this.request, nodes);

    const nodeAgentValues = await getAgentHeatmapValuesMap(nodes.map(n => n.item_id));

    for (const node of nodes) {
      const cluster = node.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpuOwn = node.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memOwn = node.heatmaps.find(heatmap => heatmap.metric === 'memory');
      const agent = nodeAgentValues[node.item_id];
      const cpuVal = agent?.['cpu_util'] ?? (cpuOwn ? cpuOwn.value : null);
      const memVal = agent?.['mem_util'] ?? (memOwn ? memOwn.value : null);
      nodeTable.addRow([
        { order: 0, value: node.label, url: URL.generate('proxmox', 'node', node.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: cpuVal },
        { order: 3, value: memVal },
      ]);
    }

    nodeTable.sortByIndex(2);
    nodeTable.setBoxExport("proxmox-node-heatmap");

    tabs.push({
      title: 'Node Table',
      content: [nodeTable.generateBox()],
    });

    const vmHeatmap = await new Heatmap('proxmox', 'vm', true).virtHeatmapBox(this.request);
    await applyAgentHeatmapOverride(vmHeatmap);
    tabs.push({
      title: 'VM',
      content: Object.values(vmHeatmap),
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'vm'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    const vmAgentValues = await getAgentHeatmapValuesMap(vms.map(v => v.item_id));

    for (const vm of vms) {
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'node');
      const cpuOwn = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memOwn = vm.heatmaps.find(heatmap => heatmap.metric === 'memory');
      const agent = vmAgentValues[vm.item_id];
      const cpuVal = agent?.['cpu_util'] ?? (cpuOwn ? cpuOwn.value : null);
      const memVal = agent?.['mem_util'] ?? (memOwn ? memOwn.value : null);
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('proxmox', 'vm', vm.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: host ? host._parent.label : 'undefined', url: host ? URL.generate('proxmox', 'node', host.parent) : undefined },
        { order: 3, value: cpuVal },
        { order: 4, value: memVal },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport("proxmox-vm-heatmap");

    tabs.push({
      title: 'VM Table',
      content: [vmTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxTopPage extends ProxmoxPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('proxmox', 'vm');
    top.setParentSubsystem('cluster');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['cluster'],
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class ProxmoxOverviewPage extends ProxmoxPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('proxmox');
    let nodes = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.PROXMOX, subsystem: 'node' });

    // ACL filter
    nodes = await ACLCheck.filterObjectItemsWithRequest(this.request, nodes);

    overview.addCategory('Node', nodes.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Node',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxLogsPage extends ProxmoxPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}

export class ProxmoxConfigurationPage extends ProxmoxPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // node
    let nodes = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'node' });

    const nodeTable = new ConfigurationTable(nodes.map(node => node.item_id), ['status', 'uptime', 'maxcpu', 'maxdisk', 'maxmem'], ['cluster']);
    nodeTable.setItemLabel("Node");
    nodeTable.setAcl(this.request);

    tabs.push({
      title: 'Node',
      content: [await nodeTable.generate()],
    });

    // VM
    let vms = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'vm' });

    const vmTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['status', 'cpus', 'maxdisk', 'maxmem'], ['cluster', 'node']);
    vmTable.setItemLabel("VM");
    vmTable.setAcl(this.request);

    tabs.push({
      title: 'VM',
      content: [await vmTable.generate()],
    });

    // LXC
    let lxcs = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'lxc' });

    const lxcTable = new ConfigurationTable(lxcs.map(lxc => lxc.item_id), ['status', 'maxmem'], ['cluster', 'node']);
    lxcTable.setItemLabel("LXC");
    lxcTable.setAcl(this.request);

    tabs.push({
      title: 'LXC',
      content: [await lxcTable.generate()],
    });

    // VM Snapshots
    const vmSnapshotProps = (await this.itemPropertiesRepository.find({
      where: {
        property_name: 'snapshot_list',
        item_id: In(vms.map(vm => vm.item_id)),
        property_value: Not('{}'),
      },
    }));

    if (vmSnapshotProps.length > 0) {
      tabs.push({
        title: 'VM Snapshots',
        tabId: 'vm-snapshots',
        content: [
          await createProxmoxSnapshotTable(vmSnapshotProps, true, 'vm'),
        ],
      });
    }

    // LXC Snapshots
    const lxcSnapshotProps = (await this.itemPropertiesRepository.find({
      where: {
        property_name: 'snapshot_list',
        item_id: In(lxcs.map(lxc => lxc.item_id)),
        property_value: Not('{}'),
      },
    }));

    if (lxcSnapshotProps.length > 0) {
      tabs.push({
        title: 'LXC Snapshots',
        tabId: 'lxc-snapshots',
        content: [
          await createProxmoxSnapshotTable(lxcSnapshotProps, true, 'lxc'),
        ],
      });
    }

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('proxmox')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxArchitecturePage extends ProxmoxPage {
  title: string = 'Architecture';

  async getPage() {
    let title = 'Architecture';
    let tabs: Tab[] = [];

    let vmSunburst: SunburstItem[] = [];
    let clusters = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: 'cluster' });
    for (const cluster of clusters) {
      let nodeTotal = 0;

      // nodes under cluster
      let clusterNodes = await new Item(cluster.item_id).findChildren('proxmox', 'node');
      let nodeIds = clusterNodes.map((clusterNode) => clusterNode.child_id);
      let nodeUsedMem = await new MetricService('memused', nodeIds).getAverage(60);
      let nodeTotalMem = await new MetricService('memtotal', nodeIds).getAverage(60);
      for (const node of clusterNodes) {
        nodeTotal += +nodeTotalMem[node.child_id];
        vmSunburst.push({
          item_id: node.child_id,
          label: node.child_label,
          parent_id: cluster.item_id,
          parent_label: cluster.label,
          value: nodeUsedMem[node.child_id] ? +nodeUsedMem[node.child_id] : 0,
        });

        // vm under node
        let nodeVMs = await new Item(node.child_id).findChildren('proxmox', 'vm');
        let vmIds = nodeVMs.map((nodeVM) => nodeVM.child_id);
        let vmUsedMem = await new MetricService('mem', vmIds).getAverage(60);
        for (const vm of nodeVMs) {
          vmSunburst.push({
            item_id: vm.child_id,
            label: vm.child_label,
            parent_id: node.child_id,
            parent_label: node.child_label,
            value: vmUsedMem[vm.child_id] ? +vmUsedMem[vm.child_id] : 0,
          });
        }
      }
      vmSunburst.push({
        item_id: cluster.item_id,
        label: cluster.label,
        parent_id: '',
        parent_label: '',
        value: nodeTotal ? nodeTotal : 0,
      });
    }

    let sunburstBox: SunburstBox = {
      type: BOX_TYPE.SunburstBox,
      items: vmSunburst,
    };

    tabs.push({
      title: 'VM',
      content: [sunburstBox],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxVmtopPage extends ProxmoxPage {
  title: string = 'VM Top';
}

// Totals

export abstract class ProxmoxClusterTotalsPage extends ProxmoxTotalsPage {
  subsystem: string = 'cluster';
  itemId: string;
  withItemId: boolean = true;
}

export class ProxmoxClustervmtotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = "VM Totals " + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "vm",
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "vm");

    let tabs: Tab[] = [];
    tabs.push({
      title: "CPU",
      tabId: "cpu",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmCpuCoresAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem,
            }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: "CPU %",
      tabId: "cpu-percent",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmCpuAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem,
            }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    let memoryTab: Tab = {
      title: "Memory",
      content: [],
      subTabs: []
    };
    memoryTab.subTabs.push({
      title: "Memory %",
      tabId: "memory-percent",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmMemUtilHostAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem,
            }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    memoryTab.subTabs.push({
      title: "Memory Used",
      tabId: "memory-used",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmMemusedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
                label: parent.label,
                subsystem: parent.subsystem,
              }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    memoryTab.subTabs.push({
      title: "Memory Free",
      tabId: "memory-free",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmMemfreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
                label: parent.label,
                subsystem: parent.subsystem,
              }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    memoryTab.subTabs.push({
      title: "Memory Host",
      tabId: "memory-host",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmMemhostAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
                label: parent.label,
                subsystem: parent.subsystem,
              }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    tabs.push(memoryTab);
    tabs.push({
      title: "Data",
      tabId: "data",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmDiskreadAggrMetric().init(), await new ProxmoxMetrics.VmDiskwriteAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem,
            }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: "LAN",
      tabId: "lan",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmNetinAggrMetric().init(), await new ProxmoxMetrics.VmNetoutAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem,
            }
            : undefined,
          label: "VM",
        } as FourGraphBox,
      ],
    });
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "vm", itemIds);
    tabFactory.addTab(
      "CPU",
      [
        { metric: "psi_cpu_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help,
    );
    tabFactory.addTab(
      "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help,
    );
    tabFactory.addTab(
      "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help,
    );


    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: tabFactory.getTabs(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxClusterlxctotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LXC Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lxc',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'lxc');

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcCpuCoresAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcCpuAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Used',
      tabId: 'memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcMemusedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Free',
      tabId: 'memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcMemfreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      tabId: 'memory-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcMemUtilHostAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcDiskreadAggrMetric().init(), await new ProxmoxMetrics.LxcDiskwriteAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcNetinAggrMetric().init(), await new ProxmoxMetrics.LxcNetoutAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'LXC'
        } as FourGraphBox,
      ],
    });

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "lxc", itemIds);
    tabFactory.addTab(
      "CPU",
      [
        { metric: "psi_cpu_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help,
    );
    tabFactory.addTab(
      "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help
    );
    tabFactory.addTab(
      "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help
    );


    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: tabFactory.getTabs(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxClusternodetotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Node Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'node',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node');

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeCpuCoresAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node',
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeCpuAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node',
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Used',
      tabId: 'memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeMemusedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Free',
      tabId: 'memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeMemfreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Shared (KSM)',
      tabId: 'memory-shared',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeMemsharedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'ZFS ARC',
      tabId: 'arc-size',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeArcsizeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      tabId: 'memory-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeMemUtilHostAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Swap Used',
      tabId: 'swap-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeSwapusedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Swap Free',
      tabId: 'swap-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeSwapfreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Swap %',
      tabId: 'swap-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeSwapUtilAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU IO Wait',
      tabId: 'cpu-iowait',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeIowaitAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeNetinAggrMetric().init(), await new ProxmoxMetrics.NodeNetoutAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'OS Disk Used %',
      tabId: 'os-disk-used-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeRootusedPercentAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'OS Disk Used',
      tabId: 'os-disk-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeRootusedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'OS Disk Free',
      tabId: 'os-disk-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeRootfreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Node'
        } as FourGraphBox,
      ],
    });

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "node", itemIds);
    tabFactory.addTab(
      "CPU",
      [{ metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items }],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help
    );
    tabFactory.addTab(
      "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help
    );
    tabFactory.addTab(
      "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      undefined,
      undefined,
      true,
      undefined,
      cpu_psi_help
    );


    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: tabFactory.getTabs(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxClusterstoragetotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Node Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'storage');

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Used',
      tabId: 'capacity-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.StorageUsedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Storage'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Used %',
      tabId: 'capacity-used-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.StorageUsedPercentAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Storage'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Free',
      tabId: 'capacity-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.StorageFreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Storage'
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

// Single

export abstract class ProxmoxSingleItemPage extends ProxmoxPage {
  subsystem: string;
  itemId: string;
  parentSubsystem: string = 'cluster';
  parentId: string;
}

// Mapping: proxmox heatmap metric key → linux/windows agent heatmap metric key.
// Persisted in heatmaps.metric column; Virtualization.ts heatmap[].key for proxmox is 'memory'/'cpu_utilization_percent',
// for linux/server it's 'mem_util'/'cpu_util'.
const PROXMOX_AGENT_HEATMAP_METRIC_MAP: Record<string, string> = {
  memory: 'mem_util',
  cpu_utilization_percent: 'cpu_util',
};

/** Returns map vmItemId → { agentHeatmapMetric → freshValue } for items with agent_mapping. */
async function getAgentHeatmapValuesMap(itemIds: string[]): Promise<Record<string, Record<string, number>>> {
  if (itemIds.length === 0) return {};
  const mappings = await getDataSource().getRepository(AgentMapping).find({
    where: { item_id: In(itemIds) },
    relations: { _agent: { heatmaps: true } },
  });
  if (mappings.length === 0) return {};
  const staleThreshold = Date.now() - 24 * 60 * 60 * 1000;
  const result: Record<string, Record<string, number>> = {};
  for (const m of mappings) {
    if (!m._agent?.heatmaps) continue;
    const fresh: Record<string, number> = {};
    for (const h of m._agent.heatmaps) {
      if (h.updatedAt && h.updatedAt.getTime() < staleThreshold) continue;
      if (h.value == null) continue;
      fresh[h.metric] = h.value;
    }
    if (Object.keys(fresh).length > 0) result[m.item_id] = fresh;
  }
  return result;
}

/** Mutates the heatmap content: for items with an OS agent_mapping, replaces proxmox-side percent with agent's percent. */
async function applyAgentHeatmapOverride(content: HeatmapContent): Promise<void> {
  const box = content?.heatmapBox as HeatmapBox | undefined;
  if (!box?.metrics?.length) return;

  const itemIds: string[] = [];
  const seen = new Set<string>();
  for (const m of box.metrics) {
    for (const item of m.items || []) {
      if (item.item_id && !seen.has(item.item_id)) {
        seen.add(item.item_id);
        itemIds.push(item.item_id);
      }
    }
  }

  const agentValues = await getAgentHeatmapValuesMap(itemIds);
  if (Object.keys(agentValues).length === 0) return;

  for (const m of box.metrics) {
    const agentMetricKey = PROXMOX_AGENT_HEATMAP_METRIC_MAP[m.metric];
    if (!agentMetricKey) continue;
    for (const item of m.items || []) {
      const v = agentValues[item.item_id]?.[agentMetricKey];
      if (v != null) item.percent = v;
    }
  }
}

async function appendProxmoxAgentTabs(tabs: Tab[], itemId: string): Promise<void> {
  const agent = await getDataSource().getRepository(AgentMapping).findOne({
    where: { item_id: itemId },
    relations: { _agent: true },
  });

  if (!agent?._agent) {
    return;
  }

  const hwType = agent._agent.hw_type;

  if (hwType === 'linux') {
    tabs.push({
      title: 'Memory (Agent)',
      tabId: 'memory-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new LinuxOldMetrics.MemoryUsedMetric().init(),
          new LinuxOldMetrics.MemoryFreeMetric().init(),
          new LinuxOldMetrics.MemoryFSCacheMetric().init(),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Memory % (Agent)',
      tabId: 'memory-percent-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new LinuxOldMetrics.MemoryUtilPercentMetric().init(),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Paging (Agent)',
      tabId: 'paging-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new LinuxMetrics.Metric('server', 'pgs1').getGraph(CHART_TYPE.line, false, -1, Color.palette.redDark),
          new LinuxMetrics.Metric('server', 'pgs2').getGraph(CHART_TYPE.line, false, 1, Color.palette.blueDark),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
  } else if (hwType === 'windows') {
    tabs.push({
      title: 'Memory (Agent)',
      tabId: 'memory-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new WindowsMetrics.Metric('server', 'used_bytes').getGraph(CHART_TYPE.area, true, 0, Color.palette.red),
          new WindowsMetrics.Metric('server', 'avail_m_bytes').getGraph(CHART_TYPE.area, true, 1, Color.palette.green),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Memory % (Agent)',
      tabId: 'memory-percent-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new WindowsMetrics.Metric('server', 'memory_percent').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
  }
}

export class ProxmoxVmPage extends ProxmoxSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['maxcpu'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['maxcpu'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.VmCpuCoresMetric().init(),
            new ProxmoxMetrics.VmMaxCpuCoresMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.VmCpuCoresMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpuCores
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.VmCpuCoresMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpuCores
        }),
      ],
      help: cpu_peak_help,
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmCpuMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.VmCpuMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_vm',
          interval: 'year',
          max: 100
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.VmCpuMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_vm',
          interval: 'month',
          max: 100
        }),
      ],
    });
    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.VmMemMetric().init(),
            new ProxmoxMetrics.VmMemFreeMetric().init(),
            new ProxmoxMetrics.VmMaxmemMetric().init(),
            new ProxmoxMetrics.VmMemhostMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      tabId: 'memory-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.VmMemUtilHostMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmDiskreadMetric().init(), await new ProxmoxMetrics.VmDiskwriteMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: "LAN",
      tabId: "lan",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmNetinMetric().init(), await new ProxmoxMetrics.VmNetoutMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let psiTabs: Tab[] = [];

    psiTabs.push({
      title: "CPU",
      tabId: "cpupresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmPsiCPUFullMetric().init(), await new ProxmoxMetrics.VmPsiCPUSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "Memory",
      tabId: "memorypresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmPsiMemoryFullMetric().init(), await new ProxmoxMetrics.VmPsiMemorySomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "IO",
      tabId: "iopresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.VmPsiIOFullMetric().init(), await new ProxmoxMetrics.VmPsiIOSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });

    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: psiTabs,
    });

    tabs.push(await ConfigurationDetection.genConfigurationDetectionTab(item.item_id));

    const vmNodes = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: 'proxmox',
        subsystem: 'node_vm',
        parents: {
          parent: this.itemId
        }
      }
    });

    tabs.push({
      title: 'Migration',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node_vm')
          .addItems(vmNodes.map(item => item.item_id))
          .addMetric('cpu_utilization_percent', CHART_TYPE.line, false)
          .setAggregated()
          .setParent({
            label: 'Node',
            subsystem: 'node'
          })
          .setLabel('VM')
          .generateGraph()
      ],
    });

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'storage', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    // Snapshots tab
    const vmSnapshots = await this.itemPropertiesRepository.findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });
    if (vmSnapshots.length > 0) {
      const snapshotTab: Tab = {
        title: 'Snapshots',
        subTabs: [],
        content: [],
      };
      snapshotTab.subTabs.push({
        title: 'Snapshots',
        content: [
          await createProxmoxSnapshotTable(vmSnapshots, false, 'vm'),
        ],
      });
      snapshotTab.subTabs.push({
        title: 'Snapshot Count',
        tabId: 'snapshot-count',
        content: [{
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new ProxmoxMetrics.VmSnapshotCountMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox],
      });
      tabs.push(snapshotTab);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxNodePage extends ProxmoxSingleItemPage {
  subsystem: string = 'node';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'Node ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['maxcpu'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['maxcpu'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeCpuCoresMetric().init(),
            new ProxmoxMetrics.NodeMaxCpuCoresMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.NodeCpuCoresMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpuCores
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.NodeCpuCoresMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpuCores
        }),
      ],
      help: cpu_peak_help,
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodeCpuMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.NodeCpuMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: 100
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.NodeCpuMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: 100
        }),
      ],
    });
    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeMemusedMetric().init(),
            new ProxmoxMetrics.NodeMemfreeMetric().init(),
            new ProxmoxMetrics.NodeMemtotalMetric().init(),
            new ProxmoxMetrics.NodeMemsharedMetric().init(),
            new ProxmoxMetrics.NodeArcsizeMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      tabId: 'memory-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeMemUtilHostMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Swap',
      tabId: 'swap',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeSwapusedMetric().init(),
            //new ProxmoxMetrics.NodeSwapfreeMetric().init(),
            new ProxmoxMetrics.NodeSwaptotalMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Swap %',
      tabId: 'swap-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeSwapUtilMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU IO Wait',
      tabId: 'cpu-iowait',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeIowaitMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeNetinMetric().init(),
            new ProxmoxMetrics.NodeNetoutMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'OS Disk Used %',
      tabId: 'os-disk-used-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeRootusedPercentMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'OS Disk',
      tabId: 'os-disk',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.NodeRootusedMetric().init(),
            new ProxmoxMetrics.NodeRootfreeMetric().init(),
            new ProxmoxMetrics.NodeRoottotalMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let psiTabs: Tab[] = [];
    psiTabs.push({
      title: "CPU",
      tabId: "cpupresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodePsiCPUSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "Memory",
      tabId: "memorypresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodePsiMemoryFullMetric().init(), await new ProxmoxMetrics.NodePsiMemorySomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "IO",
      tabId: "iopresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.NodePsiIOFullMetric().init(), await new ProxmoxMetrics.NodePsiIOSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: psiTabs,
    });

    let mapping = new Mapping(this.itemId, MappingType.storage);
    if (await mapping.isExists()) {
      tabs.push({
        title: 'Volumes',
        content: [await mapping.genTable()],
      });
    }

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'node', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxLxcPage extends ProxmoxSingleItemPage {
  subsystem: string = 'lxc';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LXC ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    const summary = await new Summary(this.itemId, this.request).gen();
    if (summary) {
      tabs.push(summary);
    }
    tabs.push({
      title: 'CPU',
      tabId: 'cpucores',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new ProxmoxMetrics.LxcCpuCoresMetric().init(),
            await new ProxmoxMetrics.LxcCpuMaxMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcCpuMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: "Memory",
      tabId: "memory",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new ProxmoxMetrics.LxcMemMetric().init(),
            await new ProxmoxMetrics.LxcMemFreeMetric().init(),
            await new ProxmoxMetrics.LxcMaxmemMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      tabId: 'memory-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new ProxmoxMetrics.LxcMemUtilHostMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcDiskreadMetric().init(), await new ProxmoxMetrics.LxcDiskwriteMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcNetinMetric().init(), await new ProxmoxMetrics.LxcNetoutMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let psiTabs: Tab[] = [];

    psiTabs.push({
      title: "CPU",
      tabId: "cpupresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcPsiCPUFullMetric().init(), await new ProxmoxMetrics.LxcPsiCPUSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "Memory",
      tabId: "memorypresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcPsiMemoryFullMetric().init(), await new ProxmoxMetrics.LxcPsiMemorySomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    psiTabs.push({
      title: "IO",
      tabId: "iopresure",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new ProxmoxMetrics.LxcPsiIOFullMetric().init(), await new ProxmoxMetrics.LxcPsiIOSomeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_psi_help,
    });
    tabs.push({
      title: "Pressure",
      tabId: "presure",
      content: [],
      subTabs: psiTabs,
    });

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'lxc', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    // Snapshots tab
    const lxcSnapshots = await this.itemPropertiesRepository.findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });
    if (lxcSnapshots.length > 0) {
      const snapshotTab: Tab = {
        title: 'Snapshots',
        subTabs: [],
        content: [],
      };
      snapshotTab.subTabs.push({
        title: 'Snapshots',
        content: [
          await createProxmoxSnapshotTable(lxcSnapshots, false, 'lxc'),
        ],
      });
      snapshotTab.subTabs.push({
        title: 'Snapshot Count',
        tabId: 'snapshot-count',
        content: [{
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new ProxmoxMetrics.LxcSnapshotCountMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox],
      });
      tabs.push(snapshotTab);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxStoragePage extends ProxmoxSingleItemPage {
  subsystem: string = 'storage';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Capacity',
      tabId: 'capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.StorageUsedMetric().init(),
            new ProxmoxMetrics.StorageFreeMetric().init(),
            new ProxmoxMetrics.StorageTotalMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Capacity %',
      tabId: 'capacity-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new ProxmoxMetrics.StorageUsedPercentMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new ProxmoxMetrics.StorageUsedPercentMetric().init(),
          other_metrics: [],
          frequency: '1d',
          command: 'predict_capacity',
          interval: 'year',
          max: 100,
        }),
      ],
    });

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'storage', this.itemId)
    );

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxHealthstatusPage extends ProxmoxPage {
  title: string = 'Health Status';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    if (this.itemId) {
      // cluster
      const hs = new HealthStatus().setAcl(this.request);
      let healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    } else {
      // global
      let healthStatus = new HealthStatus().getHsTableBoxByParameters("cluster", "virtualization", "Cluster", "proxmox");
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxCapacityPage extends ProxmoxPage {
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Datastore ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    let datastores = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'storage',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Storage',
      content:
        await new CapacityTableBuilder("proxmox-storage", "storage", this.request)
          .setItemLabel("Storage")
          .addItems(datastores.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxGlobalcapacityPage extends ProxmoxPage {

  async getPage() {
    let datastores = await this.objectItemsRepository.findBy({
      hw_type: 'proxmox',
      subsystem: 'storage'
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Datastore',
      content:
        await new CapacityTableBuilder("proxmox-storage", "storage", this.request)
          .setItemLabel("Datastore")
          .addItems(datastores.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });
    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}
export class ProxmoxAdvisorPage extends ProxmoxPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}
