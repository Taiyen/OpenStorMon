import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS, UNIT_PREFIX, } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, HtmlTextBox, Metric, MetricAggregate, Page, Tab, TextBox, TopologyRequestBox } from '@xormon/common/pageResponse.dto';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper as MetricClass, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In } from 'typeorm';
import { Heatmap } from './Heatmap';
import { Overview } from './Overview';
import { Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { HealthStatus } from './HealthStatus';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { GraphBuilder } from './GraphBuilder';
import { CapacityTableBuilder } from './CapacityTableBuilder';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { License } from '@xormon/config/License';
import { Topology } from './Topology';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { StatusType } from "@xormon/entity/healthStatus.entity";
import { STATUS } from '@const/healthStatus.constants';
import { EventWrapper } from './EventWrapper';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { ITableColumn } from './Table';

const createNutanixSnapshotTable = async (properties: ItemProperty[], showVM: boolean = false, vms?: ObjectItem[]): Promise<any> => {
  try {
    let snapshotTable = new Table();

    if (showVM) {
      snapshotTable.addHeader({ value: 'VM' });
      snapshotTable.addHeader({ value: 'Cluster' });
    }

    snapshotTable
      .addHeader({ value: 'Snapshot' })
      .addHeader({ value: 'Created', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Expiration', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Status' })
      .addHeader({ value: 'Type' })
      .addHeader({ value: 'Size', unit: UNIT.bytes, decimal: 1, prefix: UNIT_PREFIX.gibi, number: true })
      .addHeader({ value: 'Disks', number: true })
      .addHeader({ value: 'ID' });

    let mappedVMs: { [item_id: string]: ObjectItem; } = {};
    if (showVM) {
      vms = vms ? vms : await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: HwTypeKey.NUTANIX,
          subsystem: 'vm',
        }, relations: {
          parents: {
            _parent: true,
          },
        },
      });

      for (const vm of vms) {
        mappedVMs[vm.item_id] = vm;
      }
    }

    for (const property of properties) {
      let snapshots: { [id: string]: { name: string; createTime: string; expirationTime: string; status: string; type: string; id: string; diskCount: number; sizeBytes: number; }; } = JSON.parse(property.property_value);
      for (const id in snapshots) {
        const snapshot = snapshots[id];
        let row: ITableColumn[] = [];
        let iNext = 0;
        if (showVM) {
          if (mappedVMs[property.item_id]) {
            const cluster = mappedVMs[property.item_id].parents.find(p => p?._parent?.subsystem === 'cluster')?._parent;
            row.push({
              order: 0,
              value: mappedVMs[property.item_id].label,
              url: URL.generate('nutanix', 'vm', property.item_id),
            });
            row.push({
              order: 1,
              value: cluster ? cluster.label : '',
              url: cluster ? URL.generate('nutanix', 'cluster', cluster.item_id) : undefined,
            });
          } else {
            row.push({ order: 0, value: 'Unknown (' + property.item_id + ')' });
            row.push({ order: 1, value: '' });
          }
          iNext = 2;
        }

        const createTimestamp = snapshot.createTime ? new Date(snapshot.createTime).getTime() / 1000 : '';
        const expirationTimestamp = snapshot.expirationTime ? new Date(snapshot.expirationTime).getTime() / 1000 : '';

        row.push(
          { order: iNext, value: snapshot.name },
          { order: iNext + 1, value: createTimestamp },
          { order: iNext + 2, value: expirationTimestamp },
          { order: iNext + 3, value: snapshot.status },
          { order: iNext + 4, value: snapshot.type },
          { order: iNext + 5, value: snapshot.sizeBytes || 0 },
          { order: iNext + 6, value: snapshot.diskCount },
          { order: iNext + 7, value: snapshot.id },
        );

        snapshotTable.addRow(row);
      }
    }

    snapshotTable.sortByIndex(showVM ? 3 : 1);
    if (showVM) {
      snapshotTable.sortByIndex(0, undefined, true);
    }

    return snapshotTable.generateBox();
  } catch (e) {
    console.error('[NutanixConfigurationPage] [SnapshotTable]:', e);
    return null;
  }
};

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};

// menu folders
export class NutanixFolder extends AbstractFolder {
  hwType: string = 'nutanix';
}

export class NutanixSubsystemFolder extends NutanixFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class NutanixRootFolder extends NutanixFolder {
  // pages: Heatmap, Configuration
  // subsystems: cluster (folders)
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'global-capacity'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, NutanixClusterFolder));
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
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, NutanixClusterFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class NutanixClusterFolder extends NutanixSubsystemFolder {
  subsystem: string = 'cluster';

  // pages: Node Totals, VM Totals, LXC Totals, Storage Totals
  // subsystems: Node (folder_items), VM (folder_items), LXC (folder_items), Storage (folder_items)
  async getChildren() {
    let menuItems = [];

    let subsystems = ['Host', 'VM'];
    let subsystemClasses = {
      "Host": NutanixHostFolder,
      "VM": NutanixVmFolder
    };

    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));

    for (let childSubsystem of subsystems) {
      menuItems.push(
        new MenuLink(
          childSubsystem + ' Totals',
          this.hwType + '/' + this.subsystem + '-' + childSubsystem.toLowerCase() + '-totals' + '?item_id=' + this.itemId,
          childSubsystem.toLowerCase() + '-totals',
          this.itemId,
          childSubsystem === 'Host' ? true : undefined
        )
      );
    }
    menuItems.push(
      new MenuLink(
        'Storage Totals',
        this.hwType + '/' + this.subsystem + '-storage-totals' + '?item_id=' + this.itemId,
        'storage-totals',
        this.itemId
      )
    );

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: childSubsystem,
      });
      if (childSubsystemItems !== null) {
        let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, subsystemClasses[childSubsystem]));
      }
    }
    menuItems.push(new MenuFolder(
      'Storage',
      this.hwType + '/storage?ids=' + this.itemId,
      this.hwType,
      'storage',
      this.itemId,
      NutanixStorageFolder
    ));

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
      menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, NutanixVmFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class NutanixChildSubsystemFolder extends NutanixSubsystemFolder {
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

export class NutanixHostFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'host';
}

export class NutanixVmFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'vm';
}

export class NutanixStoragepoolFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'storage_pool';
}

export class NutanixStoragecontainerFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'storage_container';
}

export class NutanixVirtualdiskFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'vdisk';
}

export class NutanixPhysicaldiskFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'disk';
}

export class NutanixVolumegroupFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'volume_group';
}

export class NutanixStorageFolder extends NutanixSubsystemFolder {
  subsystem: string = 'storage';
  itemId: string;

  async getChildren() {
    let menuItems: MenuItem[] = [];

    menuItems.push(new MenuFolder(
      'Storage pools',
      this.hwType + '/storage-pool?ids=' + this.itemId,
      this.hwType,
      'storage-pool',
      this.itemId,
      NutanixStoragepoolFolder
    ));
    menuItems.push(new MenuFolder(
      'Storage containers',
      this.hwType + '/storage-container?ids=' + this.itemId,
      this.hwType,
      'storage-container',
      this.itemId,
      NutanixStoragecontainerFolder
    ));
    menuItems.push(new MenuFolder(
      'Virtual disks',
      this.hwType + '/virtual-disk?ids=' + this.itemId,
      this.hwType,
      'virtual-disk',
      this.itemId,
      NutanixVirtualdiskFolder
    ));
    menuItems.push(new MenuFolder(
      'Physical disks',
      this.hwType + '/physical-disk?ids=' + this.itemId,
      this.hwType,
      'physical-disk',
      this.itemId,
      NutanixPhysicaldiskFolder
    ));
    menuItems.push(new MenuFolder(
      'Volume groups',
      this.hwType + '/volume-group?ids=' + this.itemId,
      this.hwType,
      'volume-group',
      this.itemId,
      NutanixVolumegroupFolder
    ));

    return menuItems;
  }
}

// pages
export class NutanixMetrics {
  static Metric = class extends Metric {
    subsystem: string;

    constructor(subsystem?: string, metric?: string) {
      super();
      if (subsystem) this.subsystem = subsystem;
      if (metric) {
        this.metric = metric;
        this.init();
      }
    }

    init() {
      const metric = MetricClass.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }

    getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.color = color ? color : undefined;
      return this;
    }

    getAggrGraph(type: ChartType, stacked?: boolean, order?: number, aggregate?: MetricAggregate) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.aggregate = aggregate ? aggregate : METRIC_AGGREGATE.items;
      return this;
    }
  };

  static AggrMetric = class extends this.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.items;
  };

  // VM

  static VmCpuCoresMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_cores';
    order: number = 1;
    color: string = Color.metric.cpu.total;
  };

  static VmCpuCoresUsageMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores';
    order: number = 0;
    color: string = Color.metric.cpu.used;
  };

  static VmCpuCoresUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_utilization_cores';
    order: number = 0;
  };

  static VmCpuPercentMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
    color: string = Color.metric.cpu.used;
  };

  static VmCpuPercentPeakMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent_max';
    order: number = 1;
    color = Color.metric.cpu.total;
  };

  static VmCpuPercentAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
  };

  static VmMemoryTotalMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'memory_total';
    order: number = 2;
    color: string = Color.metric.memory.total;
  };

  static VmMemoryUsageBytesMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
    color: string = Color.metric.memory.used;
  };

  static VmMemoryUsageBytesAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
  };

  static VmMemoryFreeBytesMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_free';
    order: number = 1;
    color: string = Color.metric.memory.free;
  };

  static VmMemoryFreeBytesAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_free';
    order: number = 0;
  };

  static VmDataMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'total_io_bandwidth';
    order: number = 0;
    color: string = Color.metric.used;
  };

  static VmDataAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'total_io_bandwidth';
    order: number = 0;
  };

  static VmIopsReadMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'read_io';
    order: number = -1;
    color: string = Color.metric.iops.read;
  };

  static VmIopsReadAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'read_io';
    order: number = -1;
  };

  static VmIopsWriteMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'write_io';
    order: number = 0;
    color: string = Color.metric.iops.write;
  };

  static VmIopsWriteAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'write_io';
    order: number = 0;
  };

  static VmLatencyReadMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'read_io_latency';
    order: number = -1;
    color: string = Color.metric.data.latency.read;
  };

  static VmLatencyReadAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'read_io_latency';
    order: number = -1;
  };

  static VmLatencyWriteMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'write_io_latency';
    order: number = 0;
    color: string = Color.metric.data.latency.write;
  };

  static VmLatencyWriteAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'write_io_latency';
    order: number = 0;
  };

  static VmReceivedMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'received';
    order: number = -1;
    color: string = Color.metric.network.throughput.read;
  };

  static VmReceivedAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'received';
    order: number = -1;
  };

  static VmTransmittedMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'transmitted';
    order: number = 0;
    color: string = Color.metric.network.throughput.write;
  };

  static VmTransmittedAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'transmitted';
    order: number = 0;
  };

  // Cluster

  static ClusterCpuUsageMetric = class extends this.Metric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
    color: string = Color.palette.redDark;
  };

  static ClusterCpuUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
  };

  static ClusterMemoryUsageMetric = class extends this.Metric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'memory_usage';
    order: number = 0;
    color: string = Color.palette.redDark;
  };

  static ClusterMemoryUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'memory_usage';
    order: number = 0;
  };

  static ClusterMemoryUsedMetric = class extends this.Metric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
    color: string = Color.palette.red;
  };

  static ClusterMemoryUsedAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'cluster';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
  };

  // Host

  static HostCpuCoresUsageMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores';
    order: number = 0;
    color: string = Color.metric.used;
  };

  static HostCpuCoresUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_utilization_cores';
    order: number = 0;
  };

  static HostCpuCoresMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_cores';
    order: number = 1;
    color: string = Color.metric.total;
  };

  static HostCpuUsageMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
    color: string = Color.metric.cpu.used;
  };

  static HostCpuUsagePeakMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent_max';
    order: number = 1;
    color = Color.metric.cpu.total;
  };

  static HostCpuUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
  };

  static HostMemoryUsageMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
    color: string = Color.metric.memory.used;
  };

  static HostMemoryUsageAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_used';
    order: number = 0;
  };

  static HostMemoryFreeMetric = class extends this.Metric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_free';
    order: number = 1;
    color: string = Color.metric.memory.free;
  };

  static HostMemoryFreeAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'host';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'memory_free';
    order: number = 0;
  };

  // Storage

  static StorageWriteMetricBase = class extends this.Metric {
    metric: string = 'write_io_bandwidth';
    order: number = 0;
    subsystem: string;
    color = Color.metric.write;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageWriteMetric = class extends this.StorageWriteMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageWriteMetricAggr = class extends this.StorageWriteMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageReadMetricBase = class extends this.Metric {
    metric: string = 'read_io_bandwidth';
    order: number = -1;
    subsystem: string;
    color = Color.metric.read;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageReadMetric = class extends this.StorageReadMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageReadMetricAggr = class extends this.StorageReadMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageTotalIoLatencyMetricBase = class extends this.Metric {
    metric: string = 'total_io_latency';
    order: number = 0;
    subsystem: string;
    color = Color.metric.primary;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageTotalIoLatencyMetric = class extends this.StorageTotalIoLatencyMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageTotalIoLatencyMetricAggr = class extends this.StorageTotalIoLatencyMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageReadIoMetricBase = class extends this.Metric {
    metric: string = 'read_io';
    order: number = -1;
    subsystem: string;
    color = Color.metric.read;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageReadIoMetric = class extends this.StorageReadIoMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageReadIoMetricAggr = class extends this.StorageReadIoMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageWriteIoMetricBase = class extends this.Metric {
    metric: string = 'write_io';
    order: number = 0;
    subsystem: string;
    color = Color.metric.write;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageWriteIoMetric = class extends this.StorageWriteIoMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageWriteIoMetricAggr = class extends this.StorageWriteIoMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageTotalIoMetricBase = class extends this.Metric {
    metric: string = 'total_io';
    order: number = 0;
    subsystem: string;
    color = Color.metric.primary;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageTotalIoMetric = class extends this.StorageTotalIoMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageTotalIoMetricAggr = class extends this.StorageTotalIoMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageLatencyMetricBase = class extends this.Metric {
    metric: string = 'total_io_latency';
    order: number = 0;
    subsystem: string;
    color = Color.metric.primary;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageLatencyMetric = class extends this.StorageLatencyMetricBase {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  static StorageLatencyMetricAggr = class extends this.StorageLatencyMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  // Storage capacity

  static StorageCapacityUsedMetricBase = class extends this.Metric {
    metric: string = 'capacity_used';
    order: number = 0;
    subsystem: string;
    color = Color.metric.usedArea;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageCapacityUsedMetricAggr = class extends this.StorageCapacityUsedMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  static StorageCapacityFreeMetricBase = class extends this.Metric {
    metric: string = 'capacity_free';
    order: number = 1;
    subsystem: string;
    color = Color.metric.freeArea;

    constructor(subsystem: string) {
      super();
      this.subsystem = subsystem;
    }
  };

  static StorageCapacityFreeMetricAggr = class extends this.StorageCapacityFreeMetricBase {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };

  // storage_container_vm: provisioned/used capacity aggregated per VM (one series per VM)
  static StorageContainerVmProvisionedAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'storage_container_vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'provisioned_space';
    order: number = 0;
  };

  static StorageContainerVmUsedAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'storage_container_vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'used_space';
    order: number = 0;
  };
}

export class NutanixPage extends AbstractPage {
  hwType: string = 'nutanix';
  rootFolder: Newable<AbstractFolder> = NutanixRootFolder;
  withItemId: boolean = true;
}

export class NutanixTotalsPage extends NutanixPage {
  withItemId: boolean = true;
}

export class NutanixHeatmapPage extends NutanixPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('nutanix', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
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

    for (const vm of vms) {
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'host');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_usage');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('nutanix', 'vm', vm.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: host ? host._parent.label : 'undefined', url: host ? URL.generate('nutanix', 'host', host.parent) : undefined },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport("nutanix-vm-heatmap");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    tabs.push({
      title: 'Host',
      content:
        Object.values(await new Heatmap('nutanix', 'host', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // Host table
    let hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'host'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    for (const host of hosts) {
      const cluster = host.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpu = host.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = host.heatmaps.find(heatmap => heatmap.metric === 'memory_usage');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate('nutanix', 'host', host.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(2);
    hostTable.setBoxExport("nutanix-host-heatmap");

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixTopPage extends NutanixPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('nutanix', 'vm');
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

export class NutanixConfigurationPage extends NutanixPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // Host
    let hostTable = new Table()
      .addHeader({ value: 'Host', property: 'name', url: '{{this}}' })
      .addHeader({ value: 'IP Address', property: 'ip_address' })
      .addHeader({ value: 'Memory', number: true, unit: UNIT.bytes, property: 'memory', prefix: UNIT_PREFIX.giga, multiplier: 1024 })
      .addHeader({ value: 'CPU', number: true, unit: UNIT.cpu, property: 'cpu_count' })
      .addHeader({ value: 'Socket', number: true, property: 'socket_count' })
      .addHeader({ value: 'CPU model', property: 'cpu_model' })
      .addHeader({ value: 'Version', property: 'version' });
    let hosts = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'host' });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    await hostTable.addPropertiesItems(hosts.map(item => item.item_id));

    tabs.push({
      title: 'Host',
      content: [hostTable.generateBox()],
    });

    // VM
    let vms = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'vm' });

    const vmConfigurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['cpu_count', 'memory', 'ip_address', 'os'], ['cluster', 'host']);
    vmConfigurationTable.setAcl(this.request);
    vmConfigurationTable.setItemLabel("VM");

    tabs.push({
      title: 'VM',
      content: [
        await vmConfigurationTable.generate()
      ],
    });

    // Physical Disk
    let disks = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'disk' });

    const diskConfigurationTable = new ConfigurationTable(disks.map(item => item.item_id), ['type', 'physical_size'], ['cluster', 'host']);
    diskConfigurationTable.setAcl(this.request);
    diskConfigurationTable.setItemLabel("Disk");

    tabs.push({
      title: 'Physical Disk',
      content: [await diskConfigurationTable.generate()],
    });

    // Virtual Disk
    let vdisks = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'vdisk' });

    const vdiskConfigurationTable = new ConfigurationTable(vdisks.map(item => item.item_id), ['capacity'], ['cluster', 'storage_container', 'vm']);
    vdiskConfigurationTable.setAcl(this.request);
    vdiskConfigurationTable.setItemLabel("Disk");

    tabs.push({
      title: 'Virtual Disk',
      content: [await vdiskConfigurationTable.generate()],
    });

    // Storage containers
    let storageContainers = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'storage_container' });

    const storageContainerConfigurationTable = new ConfigurationTable(storageContainers.map(item => item.item_id), ['capacity_size', 'capacity_used', 'capacity_free', 'compression_enabled', 'is_nutanix_managed'], ['cluster']);
    storageContainerConfigurationTable.setAcl(this.request);
    storageContainerConfigurationTable.setItemLabel("Storage Container");

    tabs.push({
      title: 'Storage Container',
      content: [await storageContainerConfigurationTable.generate()],
    });

    // Storage pools
    let storagePools = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'storage_pool' });

    const storagePoolsConfigurationTable = new ConfigurationTable(storagePools.map(item => item.item_id), ['capacity_size', 'capacity_used', 'capacity_free'], ['cluster']);
    storagePoolsConfigurationTable.setAcl(this.request);
    storagePoolsConfigurationTable.setItemLabel("Storage Pool");

    tabs.push({
      title: 'Storage Pool',
      content: [await storagePoolsConfigurationTable.generate()],
    });

    // Volume Groups
    let volumeGroups = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'volume_group' });

    const volumeGroupConfigurationTable = new ConfigurationTable(volumeGroups.map(item => item.item_id), ['capacity_total', 'capacity_used', 'capacity_free', 'sharing_status', 'iscsi_target_name', 'usage_type'], ['cluster']);
    volumeGroupConfigurationTable.setAcl(this.request);
    volumeGroupConfigurationTable.setItemLabel("Volume Group");

    tabs.push({
      title: 'Volume Group',
      content: [await volumeGroupConfigurationTable.generate()],
    });

    // Snapshots (Recovery Points)
    const snapshotProperties = (await getDataSource().getRepository(ItemProperty).find({
      where: {
        property_name: 'snapshot_list',
      },
      relations: {
        _item: true,
      },
    })).filter(s => s._item !== null && s._item.hw_type === 'nutanix');

    const snapshotIds = await ACLCheck.filterItemsWithRequest(this.request, snapshotProperties.map(s => s.item_id));

    if (snapshotIds.length > 0) {
      tabs.push({
        title: 'Snapshots',
        content: [
          await createNutanixSnapshotTable(snapshotProperties.filter(s => snapshotIds.includes(s.item_id)), true),
        ],
      });
    }

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('nutanix')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixVmtopPage extends NutanixPage {
  title: string = 'VM Top';
}

export class NutanixOverviewPage extends NutanixPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('nutanix');
    let hosts = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.NUTANIX, subsystem: 'host' });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    overview.addCategory('Host', hosts.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Host',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixLogsPage extends NutanixPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}

export class NutanixTopologyPage extends NutanixPage {
  title: string = 'Topology';

  async getPage() {
    this.page = new Page('Topology', [
      await Topology.getTopologyRequestTab(this.hwType)
    ]);
    return this.page;
  }
}

// Totals

export abstract class NutanixClusterTotalsPage extends NutanixTotalsPage {
  withItemId: boolean = true;
  subsystem: string = 'cluster';
}

export class NutanixClustervmtotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm');

    let tabs: Tab[] = [];

    const subTabs: Tab[] = [
      {
        title: 'CPU',
        tabId: 'cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.VmCpuCoresUsageAggrMetric().init()],
            uuids: itemIds,
            aggregated: true,
            parent: parent
              ? {
                subsystem: parent.subsystem,
                label: parent.label
              } : undefined,
            label: 'VM'
          } as FourGraphBox,
        ],
      },
      {
        title: 'CPU%',
        tabId: 'cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.VmCpuPercentAggrMetric().init()],
            uuids: itemIds,
            aggregated: true,
            parent: parent,
            label: 'VM'
          } as FourGraphBox,
        ],
      }
    ];

    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: subTabs
    });

    tabs.push({
      title: 'Memory used',
      tabId: 'memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmMemoryUsageBytesAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory free',
      tabId: 'memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmMemoryFreeBytesAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmDataAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmIopsReadAggrMetric().init(), await new NutanixMetrics.VmIopsWriteAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Latency',
      tabId: 'latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmLatencyReadAggrMetric().init(), await new NutanixMetrics.VmLatencyWriteAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmReceivedAggrMetric().init(), await new NutanixMetrics.VmTransmittedAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'VM'
        } as FourGraphBox,
      ],
    });
    const hasSnapshots = itemIds.length > 0 ? await getDataSource().getRepository(ItemProperty).findOneBy({
      property_name: 'snapshot_list',
      item_id: In(itemIds),
    }) : null;
    if (hasSnapshots) {
      tabs.push({
        title: 'Snapshots',
        tabId: 'snapshots',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new NutanixMetrics.Metric('vm', 'total_snapshots_size')
                  .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
            ],
            uuids: itemIds,
            aggregated: true,
            parent: parent,
            label: 'VM'
          } as FourGraphBox,
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixClusterhosttotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Host Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host');

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.HostCpuCoresUsageAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent
            ? {
              label: parent.label,
              subsystem: parent.subsystem
            } : undefined,
          label: 'Host'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU%',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.HostCpuUsageAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'Host'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory used',
      tabId: 'memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.HostMemoryUsageAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'Host'
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory free',
      tabId: 'memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.HostMemoryFreeAggrMetric().init()],
          uuids: itemIds,
          aggregated: true,
          parent: parent,
          label: 'Host'
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixClusterstoragetotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage Totals ' + (item !== null ? item.label : this.itemId);

    let storages = [
      {
        label: "Pool",
        subsystem: "storage_pool"
      },
      {
        label: "SC",
        subsystem: "storage_container"
      },
      {
        label: "VDisk",
        subsystem: "vdisk"
      },
      {
        label: "Disk",
        subsystem: "disk"
      },
      {
        label: "VG",
        subsystem: "volume_group"
      }
    ];

    let children = await this.itemRelationsRepository.find({ where: { parent: this.itemId, _child: { subsystem: In(['vdisk', 'disk', 'storage_pool', 'storage_container', 'volume_group']) } }, relations: { _child: true } });

    let tabs: Tab[] = [];

    for (const storage of storages) {
      const itemIds = (children.filter((obj) => {
        return obj._child.subsystem === storage.subsystem;
      })).map(item => item.child);

      const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, storage.subsystem);

      tabs.push({
        title: storage.label + " Data",
        tabId: storage.subsystem + '-data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new NutanixMetrics.StorageReadMetricAggr(storage.subsystem).init(),
              await new NutanixMetrics.StorageWriteMetricAggr(storage.subsystem).init()
            ],
            uuids: itemIds,
            aggregated: true,
            parent: parent
              ? {
                label: parent.label,
                subsystem: parent.subsystem
              } : undefined,
            label: storage.label
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: storage.label + " IO",
        tabId: storage.subsystem + '-io',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new NutanixMetrics.StorageReadIoMetricAggr(storage.subsystem).init(),
              await new NutanixMetrics.StorageWriteIoMetricAggr(storage.subsystem).init()
            ],
            uuids: itemIds,
            aggregated: true,
            parent: parent,
            label: storage.label
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: storage.label + " Latency",
        tabId: storage.subsystem + '-latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new NutanixMetrics.StorageLatencyMetricAggr(storage.subsystem).init()
            ],
            uuids: itemIds,
            aggregated: true,
            parent: parent,
            label: storage.label
          } as FourGraphBox,
        ],
      });

      if (storage.subsystem === 'storage_pool' || storage.subsystem === 'storage_container') {
        tabs.push({
          title: storage.label + " Capacity",
          tabId: storage.subsystem + '-capacity',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                await new NutanixMetrics.StorageCapacityUsedMetricAggr(storage.subsystem).init(),
                await new NutanixMetrics.StorageCapacityFreeMetricAggr(storage.subsystem).init()
              ],
              uuids: itemIds,
              aggregated: true,
              parent: parent,
              label: storage.label
            } as FourGraphBox,
          ],
        });
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

// Single

export abstract class NutanixSingleItemPage extends NutanixPage {
  subsystem: string;
}

export class NutanixVmPage extends NutanixSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['cpu_cores'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const subTabs: Tab[] = [
      {
        title: 'CPU',
        tabId: 'cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.VmCpuCoresUsageMetric().init(), await new NutanixMetrics.VmCpuCoresMetric().init()],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: await new NutanixMetrics.VmCpuCoresUsageMetric().init(),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_vm',
            interval: 'year',
            max: maxCpuCores
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: await new NutanixMetrics.VmCpuCoresUsageMetric().init(),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_vm',
            interval: 'month',
            max: maxCpuCores
          }),
        ],
      },
      {
        title: 'CPU%',
        tabId: 'cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new NutanixMetrics.VmCpuPercentMetric().init(),
              await new NutanixMetrics.VmCpuPercentPeakMetric().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
        help: cpu_peak_help,
      }
    ];

    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: subTabs
    });

    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new NutanixMetrics.VmMemoryUsageBytesMetric().init(),
            await new NutanixMetrics.VmMemoryFreeBytesMetric().init(),
            await new NutanixMetrics.VmMemoryTotalMetric().init(),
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
          metrics: [await new NutanixMetrics.VmDataMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmIopsReadMetric().init(), await new NutanixMetrics.VmIopsWriteMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Latency',
      tabId: 'latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmLatencyReadMetric().init(), await new NutanixMetrics.VmLatencyWriteMetric().init()],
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
          metrics: [await new NutanixMetrics.VmReceivedMetric().init(), await new NutanixMetrics.VmTransmittedMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    const vmHosts = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: 'nutanix',
        subsystem: 'host_vm',
        parents: {
          parent: this.itemId
        }
      },
      withDeleted: true,
    });

    tabs.push({
      title: 'Migration',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host_vm')
          .addItems(vmHosts.map(item => item.item_id))
          .addMetric('cpu_utilization_percent', CHART_TYPE.line, false)
          .setAggregated()
          .setParent({
            label: 'Host',
            subsystem: 'host'
          })
          .setLabel('VM')
          .generateGraph()
      ],
    });

    // Snapshots tab
    const vmSnapshotProperties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });

    if (vmSnapshotProperties.length > 0) {
      const snapshotTab: Tab = {
        title: 'Snapshots',
        content: [],
        subTabs: [{
          title: 'Snapshots',
          tabId: 'snapshots-list',
          content: [
            await createNutanixSnapshotTable(vmSnapshotProperties, false),
          ],
        }, {
          title: 'Snapshots Size',
          tabId: 'snapshots-size',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new NutanixMetrics.Metric('vm', 'total_snapshots_size')
                    .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        }],
      };
      tabs.push(snapshotTab);
    }

    tabs.push(
      await ConfigurationDetection.genConfigurationDetectionTab(item.item_id)
    );

    tabs.push(
      await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
    );

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixHostPage extends NutanixSingleItemPage {
  subsystem: string = 'host';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    const vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const vmIds = vms.map(i => i.item_id);

    let title = 'Host ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['cpu_cores'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const subTabs: Tab[] = [
      {
        title: 'CPU',
        tabId: 'cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.HostCpuCoresUsageMetric().init(), await new NutanixMetrics.HostCpuCoresMetric().init()],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: await new NutanixMetrics.HostCpuCoresUsageMetric().init(),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_cpu',
            interval: 'year',
            max: maxCpuCores
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: await new NutanixMetrics.HostCpuCoresUsageMetric().init(),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_cpu',
            interval: 'month',
            max: maxCpuCores
          }),
        ],
      },
      {
        title: 'CPU%',
        tabId: 'cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new NutanixMetrics.HostCpuUsageMetric().init(),
              await new NutanixMetrics.HostCpuUsagePeakMetric().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
        help: cpu_peak_help,
      }
    ];

    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: subTabs
    });

    tabs.push({
      title: 'VM CPU',
      tabId: 'vm-cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmCpuCoresUsageAggrMetric().init()],
          uuids: vmIds,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'VM CPU%',
      tabId: 'vm-cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmCpuPercentAggrMetric().init()],
          uuids: vmIds,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.HostMemoryUsageMetric().init(), await new NutanixMetrics.HostMemoryFreeMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'VM Mem Used',
      tabId: 'vm-memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmMemoryUsageBytesAggrMetric().init()],
          uuids: vmIds,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'VM Mem Free',
      tabId: 'vm-memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.VmMemoryFreeBytesAggrMetric().init()],
          uuids: vmIds,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    // Snapshots tab (VMs on this host)
    const hostSnapshotProperties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: 'snapshot_list',
      item_id: In(vmIds),
    });
    if (hostSnapshotProperties.length > 0) {
      const snapshotVmIds = hostSnapshotProperties.map(s => s.item_id);
      const snapshotTab: Tab = {
        title: 'Snapshots',
        content: [],
        subTabs: [{
          title: 'Snapshots',
          tabId: 'snapshots-list',
          content: [
            await createNutanixSnapshotTable(hostSnapshotProperties, true, vms),
          ],
        }, {
          title: 'Snapshots Size',
          tabId: 'snapshots-size',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new NutanixMetrics.Metric('vm', 'total_snapshots_size')
                    .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
              ],
              uuids: snapshotVmIds,
              aggregated: true,
              label: 'VM',
            } as FourGraphBox,
          ],
        }],
      };
      tabs.push(snapshotTab);
    }

    tabs.push({
      title: 'Capacity',
      tabId: 'capacity',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host')
          .addItems([this.itemId])
          .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
          .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
          .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
          .generateGraph()
      ],
    });

    tabs.push({
      title: 'Capacity %',
      tabId: 'capacity-percent',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host')
          .addItems([this.itemId])
          .addMetric('capacity_used_percent', CHART_TYPE.line, false, 0)
          .generateGraph()
      ],
    });

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const diskConfigurationTable = new ConfigurationTable(disks.map(i => i.item_id), ['type', 'capacity_total', 'capacity_used', 'capacity_used_logical', 'capacity_free'], ['cluster', 'host']);
    diskConfigurationTable.setItemLabel("Disk");
    diskConfigurationTable.setAcl(this.request);
    diskConfigurationTable.setCustomPropertyLabels({
      'capacity_total': 'Total',
      'capacity_used': 'Used',
      'capacity_free': 'Free',
      'capacity_used_logical': 'Logical Used'
    });

    tabs.push({
      title: 'Disk',
      tabId: 'disk',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'disk')
          .addItems(disks.map(i => i.item_id))
          .addMetric('capacity_free', CHART_TYPE.area, true, 0)
          .setAggregated()
          .generateGraph()
      ],
    });

    tabs.push({
      title: 'Disk tbl',
      content: [
        await diskConfigurationTable.generate(),
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixStoragePage extends NutanixSingleItemPage {
  subsystem: string;
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = this.subsystem + ' ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new NutanixMetrics.StorageReadMetric(this.subsystem).init(),
            await new NutanixMetrics.StorageWriteMetric(this.subsystem).init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new NutanixMetrics.StorageReadIoMetric(this.subsystem).init(),
            await new NutanixMetrics.StorageWriteIoMetric(this.subsystem).init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Total IO',
      tabId: 'total-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.StorageTotalIoMetric(this.subsystem).init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      tabId: 'latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new NutanixMetrics.StorageLatencyMetric(this.subsystem).init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    if (['disk', 'volume_group', 'storage_pool', 'storage_container'].includes(this.subsystem)) {
      tabs.push({
        title: 'Capacity',
        tabId: 'capacity',
        content: [
          new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, this.subsystem)
            .addItems([this.itemId])
            .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
            .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
            .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
            .generateGraph()
        ],
      });
    }

    if (['disk', 'volume_group', 'storage_pool', 'storage_container'].includes(this.subsystem)) {
      tabs.push({
        title: 'Capacity %',
        tabId: 'capacity-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new NutanixMetrics.Metric(this.subsystem, 'capacity_used_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.data.capacity.used),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new NutanixMetrics.Metric(this.subsystem, 'capacity_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.data.capacity.used),
            other_metrics: [],
            frequency: '1d',
            command: 'predict_capacity',
            interval: 'year',
            max: 100,
          }),
        ],

      });
    }

    if (this.subsystem === 'storage_container') {
      let containerVms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'storage_container_vm',
          parents: {
            parent: this.itemId,
          },
        },
        relations: {
          parents: true,
        },
      });

      tabs.push({
        title: 'VM Capacity Provisioned',
        tabId: 'space-vm-provisioned',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.StorageContainerVmProvisionedAggrMetric().init()],
            uuids: containerVms.map(cv => cv.item_id),
            aggregated: true,
            parent: {
              label: 'Storage Container',
              subsystem: 'storage_container',
            },
            label: 'VM',
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'VM Capacity Used',
        tabId: 'space-vm-used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [await new NutanixMetrics.StorageContainerVmUsedAggrMetric().init()],
            uuids: containerVms.map(cv => cv.item_id),
            aggregated: true,
            parent: {
              label: 'Storage Container',
              subsystem: 'storage_container',
            },
            label: 'VM',
          } as FourGraphBox,
        ],
      });
    }

    if (['vdisk', 'storage_container', 'storage_pool', 'volume_group'].includes(this.subsystem)) {
      tabs.push(
        await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
      );
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixDiskPage extends NutanixStoragePage {
  subsystem: string = "disk";
}

export class NutanixVdiskPage extends NutanixStoragePage {
  subsystem: string = "vdisk";
}

export class NutanixStoragecontainerPage extends NutanixStoragePage {
  subsystem: string = "storage_container";
}

export class NutanixStoragepoolPage extends NutanixStoragePage {
  subsystem: string = "storage_pool";
}

export class NutanixVolumegroupPage extends NutanixStoragePage {
  subsystem: string = "volume_group";
}

export class NutanixHealthstatusPage extends NutanixPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    const healthStatusInstance = new HealthStatus().setAcl(this.request);
    let healthStatus = this.itemId
      ? healthStatusInstance.getGlobalStatusHsBox('all', await healthStatusInstance.getGlobalStatus(undefined, undefined, undefined, [this.itemId]))
      : new HealthStatus().getHsTableBoxByParameters("cluster", "virtualization", "Cluster", "nutanix");

    let ids: string[] = [];
    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId ? this.itemId : undefined,
        property_name: In(['hs', 'events', 'alerts']),
        _item: {
          hw_type: HwTypeKey.NUTANIX,
          subsystem: 'cluster'
        }
      }, relations: {
        _item: true
      }
    });

    const hs = itemProperties.find(property => property.property_name === 'hs');
    let hsRows: any = hs ? JSON.parse(hs.property_value) : {};

    // Host status table - one row per host
    const hostsData = hsRows['hosts'] || {};
    const hostUuids = Object.keys(hostsData);
    const hostItems = hostUuids.length > 0
      ? await this.objectItemsRepository.findBy({ item_id: In(hostUuids) })
      : [];

    let hsTable = new Table()
      .addHeader({ value: 'Severity', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Status' })
      .addHeader({ value: 'Notes' });

    for (const hostUuid of hostUuids) {
      const hostData = hostsData[hostUuid];
      const status = hostData['status'] || 'Good';
      const hostItem = hostItems.find(i => i.item_id === hostUuid);

      const errors = hostData['errors'] || {};
      const errorList = Object.values(errors).map((e: any) => `${e.name}: ${e.description}`);
      const notes = errorList.join('; ');

      const bgStatus = (status === 'Error' || status === 'Critical') ? STATUS.CRITICAL
        : status === 'Warning' ? STATUS.WARNING : STATUS.OK;

      hsTable.addRow([
        { order: 0, value: status, bgStatus },
        { order: 1, value: hostItem ? hostItem.label : hostUuid, url: hostItem ? URL.generate('nutanix', 'host', hostItem.item_id) : undefined },
        { order: 2, value: status },
        { order: 3, value: notes },
      ]);
    }

    const alerts = itemProperties.find(property => property.property_name === 'alerts');
    // custom table
    let alertsTable = new Table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Created' })
      .addHeader({ value: 'Severity' })
      .addHeader({ value: 'Title' })
      .addHeader({ value: 'Message' })
      .addHeader({ value: 'Last occurrence' })
      .addHeader({ value: 'Resolved' });

    if (alerts) {
      const data = (JSON.parse(alerts.property_value));
      for (const row of data) {
        alertsTable.addRow([
          { order: 0, value: alerts._item ? alerts?._item.label : row.cluster, url: alerts._item ? URL.generate('nutanix', 'cluster', alerts._item.item_id) : undefined },
          { order: 1, value: new Date(row.created_time_stamp_in_usecs / 1000) },
          { order: 2, value: row.severity },
          { order: 3, value: row.alert_title },
          { order: 4, value: row.message },
          { order: 5, value: new Date(row.last_occurrence_time_stamp_in_usecs / 1000) },
          { order: 6, value: new Date(row.resolved_time_stamp_in_usecs / 1000) },
        ]);
      }
    }
    else {
      alertsTable.addRow([
        { order: 0, value: '' },
        { order: 1, value: '' },
        { order: 2, value: '' },
        { order: 3, value: '' },
        { order: 4, value: '' },
        { order: 5, value: '' },
        { order: 6, value: '' },
      ]);
    }


    tabs.push({
      title: 'Health Status',
      content: [
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: 'Cluster'
        },
        await healthStatus,
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: 'Host'
        },
        hsTable.generateBox(),
      ],
    });

    tabs.push(
      await EventWrapper.generateTab(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster', 'nutanix_event')
    );

    tabs.push({
      title: 'Alerts',
      content: [
        alertsTable.generateBox()
      ],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixCapacityPage extends NutanixPage {
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Capacity',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster')
          .addItems([this.itemId])
          .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
          .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
          .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
          .generateGraph()
      ],
    });
    tabs.push({
      title: 'Capacity %',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster')
          .addItems([this.itemId])
          .addMetric('capacity_used_percent', CHART_TYPE.line, false, 0)
          .generateGraph()
      ],
    });
    tabs.push({
      title: 'SSD Capacity',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster')
          .addItems([this.itemId])
          .addMetric('ssd_capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
          .addMetric('ssd_capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
          .addMetric('ssd_capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
          .generateGraph()
      ],
    });
    tabs.push({
      title: 'SSD Capacity %',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster')
          .addItems([this.itemId])
          .addMetric('ssd_capacity_used_percent', CHART_TYPE.line, false, 0)
          .generateGraph()
      ],
    });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Host',
      content:
        await new CapacityTableBuilder("nutanix-cluster-host-capacity", "host", this.request)
          .setItemLabel("Host")
          .addItems(hosts.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Disk',
      content:
        await new CapacityTableBuilder("nutanix-cluster-disk-capacity", "disk", this.request)
          .setItemLabel("Disk")
          .addItems(disks.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let pools = await this.objectItemsRepository.find({
      where: { hw_type: 'nutanix', subsystem: 'storage_pool', parents: { parent: this.itemId } },
      relations: { parents: true }
    });

    tabs.push({
      title: 'Pool',
      content:
        await new CapacityTableBuilder("nutanix-cluster-pool-capacity", "storage_pool", this.request)
          .setItemLabel("Pool")
          .addItems(pools.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let storageContainers = await this.objectItemsRepository.find({
      where: { hw_type: 'nutanix', subsystem: 'storage_container', parents: { parent: this.itemId } },
      relations: { parents: true }
    });

    tabs.push({
      title: 'Storage Container',
      content:
        await new CapacityTableBuilder("nutanix-cluster-container-capacity", "storage_container", this.request)
          .setItemLabel("Storage Container")
          .addItems(storageContainers.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixGlobalcapacityPage extends NutanixPage {

  async getPage() {
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'cluster'
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Cluster',
      content:
        await new CapacityTableBuilder("nutanix-global-cluster-capacity", "cluster", this.request)
          .setItemLabel("Cluster")
          .addItems(clusters.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let hosts = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'host'
    });

    tabs.push({
      title: 'Host',
      content:
        await new CapacityTableBuilder("nutanix-global-host-capacity", "host", this.request)
          .setItemLabel("Host")
          .addItems(hosts.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let disks = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'disk'
    });

    tabs.push({
      title: 'Disk',
      content:
        await new CapacityTableBuilder("nutanix-global-disk-capacity", "disk", this.request)
          .setItemLabel("Disk")
          .addItems(disks.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let pools = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'storage_pool'
    });

    tabs.push({
      title: 'Pool',
      content:
        await new CapacityTableBuilder("nutanix-global-pool-capacity", "storage_pool", this.request)
          .setItemLabel("Pool")
          .addItems(pools.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let storageContainers = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'storage_container'
    });

    tabs.push({
      title: 'Storage Container',
      content:
        await new CapacityTableBuilder("nutanix-global-container-capacity", "storage_container", this.request)
          .setItemLabel("Storage Container")
          .addItems(storageContainers.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}

export class NutanixAdvisorPage extends NutanixPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}
