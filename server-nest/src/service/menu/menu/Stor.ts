import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TABLE_STYLE_CLASS, UNIT_PREFIX, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { CapacityTableBox, CapacityTableColumn, CapacityTableHeader, FourGraphBox, GraphTableProperty, HtmlTextBox, Page, PredictionGraphBox, RegroupButtonBox, SubTab, Tab, TextBox, HistoricalReportBox, TopologyRequestBox, TopologyRequestItem, TopologyType } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { HostCfg } from '@entity/hostcfg.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { IMetric } from '@xormon/service/metrics/Classes';
import { IMetric as IArchMetric } from "@dto/architecture.dto";
import { ClassKey } from "@const/class.constants";
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { IStorageSubsystem, IStorageSubTab, Storage } from '@xormon/service/metrics/class/Storage';
import { User } from '@xormon/service/users/User';
import { Request } from 'express';
import { In, IsNull, LessThan, Not } from 'typeorm';
import { CustomTop } from './CustomTop';
import { HealthStatus } from './HealthStatus';
import { HeatmapStorage, HeatmapStorageCapacity } from './Heatmap';
import { Overview } from './Overview';
import { buildChildCustomTableBox, buildParentCustomTableBox, ITableColumn, Table } from './Table';
import { URL } from './URL';
import { Color } from '@const/color.constants';
import { NotFoundException } from '@nestjs/common';
import { TableGenerator } from '@xormon/service/metrics/TableGenerator';
import { AbstractFolder, AbstractPage, StorAbstractFolder, StorAbstractPage } from './AbstractMenu';
import { CapacityTable } from './CapacityTable';
import { CapacityTableBuilder } from './CapacityTableBuilder';
import { createLazyContentURL } from './MenuDefinitions';
import { getParentPerItem } from '../../metrics/Definitions';
import { Summary } from './Summary';
import { ConfigurationTable } from "./ConfigurationTable";
import { generateHistoricalReportPage } from '@xormon/service/reporter/Reporter';
import { License } from "@config/License";
import { Topology } from "./Topology";
import { getSchemaOptions } from "@entity/metrics/CustomSchema";
import { TagWrapper } from '@xormon/service/tag/TagWrapper';
import { GraphBuilder } from './GraphBuilder';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import type { HasPerformanceIngredients } from '../MenuHandler';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { SnapshotEntity } from '@entity/snapshot.entity';
import { HealthStatusMirrorService } from '@xormon/service/health_status/healtStatusMirror.service';

export enum StoragePages {
  totals = 'totals',
  capacity = 'capacity',
  mapping = 'mapping',
  heatmap = 'heatmap',
  overview = 'overview',
  configuration = 'configuration',
  healthStatus = 'healthStatus',
  copyData = 'copyData',
}

export const storagePerformanceMetrics = [
  'io_rate',
  'data_rate',
  'resp_t',
];

export const STORAGE_PERFORMANCE_SUBSYSTEMS = ['pool', 'port', 'host'];

export const storageRegroupTotalMetric = {
  Data: [
    'read',
    'write'
  ],
  IO: [
    'read_io',
    'write_io'
  ],
  Latency: [
    'resp_t'
  ],
  'Block Size': [
    'block_size'
  ]
};

export const storageRegroupMetrics = {
  Read: [
    'read',
    'read_io',
    'resp_t_r',
    'block_size_r'
  ],
  Write: [
    'write',
    'write_io',
    'resp_t_w',
    'block_size_w'
  ],
  Sum: [
    'data_rate',
    'io_rate',
    'resp_t',
    'block_size'
  ]
};

export const storageRegroupPages = {
  data: [
    'read',
    'write',
    'data_rate'
  ],
  io: [
    'read_io',
    'write_io',
    'io_rate'
  ],
  resp_t: [
    'resp_t_r',
    'resp_t_w',
    'resp_t'
  ],
  block_size: [
    'block_size_r',
    'block_size_w',
    'block_size'
  ]
};

// hw_types for which the global "Pool Logical" capacity tab (logical capacity,
// compression, deduplication per pool) is generated. Currently only SWIZ exposes
// these pool metrics; add further hw_types here once their pools provide them.
const logicalCapacityHwTypes = ['swiz'];

const excludeTabHwtype = {
  configuration_pool: {
    "3par": true
  },
  configuration_tdev: {
    "vmax": true,  // vmax adds TDEV tab manually in VmaxConfigurationPage
  },
  configuration_volume: {
    "netapp": true,
    "swiz": true,  // swiz uses a dedicated lazy-content Volume tab; skip the subsystem-generated one
    "vmax": true,  // vmax adds Detail volume tab manually in VmaxConfigurationPage
  },
  configuration_volume_lazy: {
    "netapp": true  // netapp adds its own Volume tab in NetappConfigurationPage
  },
  configuration_volume_copy: {
    "swiz": true  // swiz shows Volume Copy on its dedicated Capacity page
  },
  capacity_pool: {
    "3par": true
  },
  heatmap_volume: {
    "truenas": true,
    "truenascale": true,
    "gpfs": true,
    "qumulo": true,
    "datadomain": true
  }
};

/**
 * A leading (identifying) column for the logical-capacity table that varies per
 * call site, e.g. "Device", "Pool" or "System". buildLogicalCapacityTable assigns
 * the column `order`; the caller only supplies the header and a per-item cell.
 */
export interface LogicalCapacityLeadingColumn {
  header: Partial<CapacityTableHeader>;
  getCell: (item: ObjectItem) => Omit<CapacityTableColumn, 'order'>;
}

export interface LogicalCapacityTableOptions {
  id: string;
  /** Rows of the table (already ACL-filtered). */
  items: ObjectItem[];
  /** hw_types used to load metric definitions (formatting), e.g. ['swiz']. */
  metricHwTypes: string[];
  /** Subsystem the metrics live in: pools -> 'pool', a whole system/device -> 'device'. */
  metricSubsystem: 'pool' | 'device';
  /** Identifying columns rendered before the fixed logical-capacity block. */
  leadingColumns: LogicalCapacityLeadingColumn[];
  sort: { index: number; rev?: boolean; isString?: boolean; };
}

type LogicalCapacityFixedColumn =
  | { kind: 'metric'; metric: string; label: string; parentHeader?: string; }
  | { kind: 'property'; propName: string; label: string; parentHeader?: string; };

/**
 * The shared column block (in order) rendered by every logical-capacity table:
 * Physical / Logical / HW+SW Compression / Data Deduplication / savings / overallocation.
 * A single source of truth so headers and row cells can never drift apart.
 */
const LOGICAL_CAPACITY_FIXED_COLUMNS: LogicalCapacityFixedColumn[] = [
  { kind: 'metric', metric: 'capacity_total', label: 'Total', parentHeader: 'Physical' },
  { kind: 'metric', metric: 'capacity_free', label: 'Free', parentHeader: 'Physical' },
  { kind: 'metric', metric: 'capacity_used', label: 'Used', parentHeader: 'Physical' },
  { kind: 'metric', metric: 'logical_capacity_total', label: 'Total', parentHeader: 'Logical' },
  { kind: 'metric', metric: 'logical_capacity_free', label: 'Free', parentHeader: 'Logical' },
  { kind: 'metric', metric: 'child_pool_capacity_total', label: 'Child Pool', parentHeader: 'Logical' },
  { kind: 'metric', metric: 'logical_capacity_used', label: 'Used', parentHeader: 'Logical' },
  { kind: 'metric', metric: 'logical_capacity_provisioned', label: 'Provisioned', parentHeader: 'Logical' },
  { kind: 'metric', metric: 'logical_capacity_overprovisioned', label: 'Overprovisioned', parentHeader: 'Logical' },
  { kind: 'property', propName: 'hw_compression_active', label: 'Active', parentHeader: 'HW Compression' },
  { kind: 'metric', metric: 'hw_compression_ratio', label: 'Ratio', parentHeader: 'HW Compression' },
  { kind: 'metric', metric: 'hw_compression_saving', label: 'Savings', parentHeader: 'HW Compression' },
  { kind: 'property', propName: 'sw_compression_active', label: 'Active', parentHeader: 'SW Compression' },
  { kind: 'metric', metric: 'sw_compression_ratio', label: 'Ratio', parentHeader: 'SW Compression' },
  { kind: 'metric', metric: 'sw_compression_saving', label: 'Savings', parentHeader: 'SW Compression' },
  { kind: 'property', propName: 'data_deduplication_active', label: 'Active', parentHeader: 'Data Deduplication' },
  { kind: 'metric', metric: 'dedupe_ratio', label: 'Ratio', parentHeader: 'Data Deduplication' },
  { kind: 'metric', metric: 'dedupe_saving_percent', label: 'Savings', parentHeader: 'Data Deduplication' },
  { kind: 'metric', metric: 'thin_saving', label: 'Thin savings' },
  { kind: 'metric', metric: 'total_saving', label: 'Total savings' },
  { kind: 'metric', metric: 'capacity_overallocation_percent', label: 'Overallocation' },
];

const LOGICAL_CAPACITY_ACTIVE_PROPERTIES = ['hw_compression_active', 'sw_compression_active', 'data_deduplication_active'];

const LOGICAL_CAPACITY_METRICS = LOGICAL_CAPACITY_FIXED_COLUMNS
  .filter((c): c is Extract<LogicalCapacityFixedColumn, { kind: 'metric'; }> => c.kind === 'metric')
  .map(c => c.metric);

/**
 * Builds the shared "logical capacity" capacity table (Physical / Logical /
 * compression / deduplication / savings) for a set of pools or a device. Used by
 * the global "Pool Logical" tab and the per-device SWIZ "Pool Detail" / "System"
 * tabs so the identical column layout lives in one place.
 */
export async function buildLogicalCapacityTable(opts: LogicalCapacityTableOptions): Promise<CapacityTableBox> {
  const itemIds = opts.items.map(item => item.item_id);

  // Guard: MetricsWrapper.getLastValuesFromTable builds a raw (VALUES ...) clause
  // that is malformed for an empty id list, so skip the queries when there are no rows.
  const [metricDefs, lastValues, props] = itemIds.length > 0
    ? await Promise.all([
      MetricsWrapper.getMetrics(opts.metricHwTypes, opts.metricSubsystem),
      new MetricsWrapper(LOGICAL_CAPACITY_METRICS, itemIds).getLastValuesFromTable(),
      getDataSource().getRepository(ItemProperty).find({
        where: { item_id: In(itemIds), property_name: In(LOGICAL_CAPACITY_ACTIVE_PROPERTIES) }
      })
    ])
    : [[], {} as Record<string, Record<string, number>>, [] as ItemProperty[]];

  // property_name -> (item_id -> value)
  const propByName: { [propName: string]: { [itemId: string]: string; }; } = {};
  for (const name of LOGICAL_CAPACITY_ACTIVE_PROPERTIES) propByName[name] = {};
  for (const prop of props) {
    if (propByName[prop.property_name]) propByName[prop.property_name][prop.item_id] = prop.property_value;
  }

  const mh = (metric: string, label: string, parentHeader?: string): Partial<CapacityTableHeader> => {
    const def = metricDefs.find(m => m.metric === metric) ?? Storage.metrics[metric];
    return { value: label, shortcut: def?.shortcut, number: true, prefix: def?.unit === UNIT.percent ? undefined : (def ? def.defaultPrefix : UNIT_PREFIX.tebi), decimal: def?.defaultPrecision ?? 0, parentHeader };
  };

  const table = new CapacityTable(opts.id);
  for (const lead of opts.leadingColumns) table.addHeader(lead.header);
  for (const col of LOGICAL_CAPACITY_FIXED_COLUMNS) {
    table.addHeader(col.kind === 'metric' ? mh(col.metric, col.label, col.parentHeader) : { value: col.label, parentHeader: col.parentHeader });
  }

  const leadCount = opts.leadingColumns.length;
  for (const item of opts.items) {
    const v = lastValues[item.item_id] ?? {};
    const row: CapacityTableColumn[] = opts.leadingColumns.map((lead, i) => ({ order: i, ...lead.getCell(item) }));
    LOGICAL_CAPACITY_FIXED_COLUMNS.forEach((col, i) => {
      const order = leadCount + i;
      const value = col.kind === 'metric'
        ? (v[col.metric] ?? null)
        : (propByName[col.propName]?.[item.item_id] ?? null);
      row.push({ order, value });
    });
    table.addRow(row);
  }

  table.sortByIndex(opts.sort.index, opts.sort.rev ?? false, opts.sort.isString ?? false);
  table.noDashboard();
  return table.generateBox();
}

const checkRegroupMetric = (metrics: IMetric[]): string[] | null => {
  for (const storageRegroupMetric in storageRegroupMetrics) {
    if (metrics.find(metric => storageRegroupMetrics[storageRegroupMetric].includes(metric.metric)) !== undefined) {
      if ((storageRegroupMetric === 'Read' && metrics.find(metric => storageRegroupMetrics['Write'].includes(metric.metric)) !== undefined)
        || (storageRegroupMetric === 'Write' && metrics.find(metric => storageRegroupMetrics['Read'].includes(metric.metric)) !== undefined)) {

        // total with read/write metrics
        return storageRegroupMetrics['Read'].concat(storageRegroupMetrics['Write']);
      }
      return storageRegroupMetrics[storageRegroupMetric];
    }
  }
  return null;
};

const getRegroupMetricTab = (metric: string): string | null => {
  if (metric === 'resp_t' || metric === 'block_size') {
    return 'Average';
  }
  for (const storageRegroupMetric in storageRegroupMetrics) {
    if (storageRegroupMetrics[storageRegroupMetric].find(regroupMetric => regroupMetric === metric) !== undefined) {
      return storageRegroupMetric;
    }
  }
  return null;
};

const getRegroupMetricPage = (metric: string): string | null => {
  for (const storageRegroupPage in storageRegroupPages) {
    if (storageRegroupPages[storageRegroupPage].find(regroupMetric => regroupMetric === metric) !== undefined) {
      return storageRegroupPage;
    }
  }
  return null;
};

const filterDeactivatedDevices = async (itemIds: string[]): Promise<string[]> => {
  const hostcfgs = await getDataSource().getRepository(HostCfg).findBy({
    hostcfg_id: In(itemIds)
  });
  return hostcfgs.filter(hostcfg => hostcfg.disabled !== true).map(hostcfg => hostcfg.hostcfg_id);
};

/** Peak companion `<metric>_max` of the first tab metric with an automatic or declared max column (aggregates from 5m up). */
const checkPeakMetric = (hwType: string, subsystem: string, metrics: IMetric[]): IMetric => {
  const columns = getSchemaOptions(`metrics_${hwType}_${subsystem}`)?.columns;
  const metric = metrics.find(m => columns?.[m.metric]?.automaticMax || columns?.[m.metric]?.metricType === 'max');
  if (!metric) return;
  return {
    ...metric,
    label: `${metric.label} (Peak)`,
    metric: `${metric.metric}_max`,
    color: Color.metric.secondary
  };
};

export const getStorageCustomGroupMetrics = (): IMetric[] => {
  return [
    Storage.metrics['io_rate'],
    Storage.metrics['read_io'],
    Storage.metrics['write_io'],
    Storage.metrics['data_rate'],
    Storage.metrics['read'],
    Storage.metrics['write'],
    Storage.metrics['resp_t'],
    Storage.metrics['resp_t_r'],
    Storage.metrics['resp_t_w'],
    Storage.metrics['capacity_total'],
    Storage.metrics['capacity_free'],
    Storage.metrics['capacity_used'],
    Storage.metrics['capacity_used_percent'],
    Storage.metrics['virtual_capacity_total']
  ];
};

export const storageGlobalPages = (parent: string): MenuItem[] => {
  let menuItems: MenuItem[] = [];
  menuItems.push(new MenuLink('Totals', parent + '/total', 'total'));
  menuItems.push(new MenuLink('Health Status', parent + '/health-status', 'health-status'));
  menuItems.push(new MenuLink('Heatmap', parent + '/heatmap', 'heatmap'));
  menuItems.push(new MenuLink('Capacity', parent + '/capacity', 'capacity'));
  menuItems.push(new MenuLink('Configuration', parent + '/configuration', 'configuration'));
  menuItems.push(new MenuLink('Topology', parent + '/san-topology', 'san-topology'));

  const reportsFolder = new MenuClassFolder('Reports', 'reports', true, parent + '-reports');
  reportsFolder.children = [
    new MenuLink('Overview', parent + '/overview', 'overview'),
    new MenuLink('Performance View', parent + '/global-performance', 'global-performance'),
    new MenuLink('Mapping', parent + '/mapping', 'mapping'),
    new MenuLink('Historical Reports', parent + '/historical-reports', 'historical-reports'),
    new MenuLink('TOP', parent + '/top'),
    /* new MenuLink('Hosts TOP', parent + '/hosts-top', 'configuration'),
    new MenuLink('Volumes TOP', parent + '/volumes-top', 'volumes-top'), */
    new MenuLink('Volumes Inactive', parent + '/inactive-volumes', 'inactive-volumes'),
  ];
  menuItems.push(reportsFolder);

  menuItems.push(new MenuLink('divider', 'divider-' + parent + '-reports', 'divider', 'divider-' + parent + '-reports'));
  return menuItems;
};

export const sortStorageMetrics = (metrics: IArchMetric[]): IArchMetric[] => {
  const storageMetricsMapping: { [metric: string]: number; } = {};
  let i = 0;
  for (const metric in Storage.metrics) {
    storageMetricsMapping[metric] = i;
    i++;
  }
  metrics.sort((a, b) => storageMetricsMapping[a.metric] - storageMetricsMapping[b.metric]);
  return metrics;
};

interface ItemWithProperties {
  [item_id: string]: {
    [property_name: string]: string;
  };
}

interface VolumeWithParent {
  item_id: string;
  label: string;
  hw_type: string;
  parent_label: string;
  parent_subsystem: string;
  parent_id: string;
}

interface Volume {
  [item_id: string]: {
    label: string;
    hw_type: string;
    storage_label?: string;
    storage_id?: string;
    pool_label?: string;
    pool_id?: string;
  };
}

interface NodeItems {
  [parent: string]: {
    childs: string[];
  };
}

export class StorFolder extends StorAbstractFolder {
}

export class StorSubsystemFolder extends StorFolder {
  itemIds: string[];

  constructor(hwType: string, subsystem?: string, itemId?: string[] | string) {
    super(hwType);
    if (itemId !== null) {
      if (Array.isArray(itemId)) {
        if (itemId.length === 1) {
          this.itemId = itemId[0];
        } else {
          this.itemIds = itemId;
        }
      } else {
        this.itemId = itemId;
      }
    }
    if (subsystem !== null) {
      this.subsystem = subsystem.toString();
    }
  }
}

export class StorRootFolder extends StorFolder {
  constructor(hw_type: string, public request?: Request) {
    super(hw_type);
  }

  async getChildren() {
    //let menuItems = storageGlobalPages(this.hwType.toLowerCase());
    let menuItems: MenuItem[] = [];

    let root_subsystem = 'device';
    let devices = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: root_subsystem,
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

      devices = devices.filter(device => ids.includes(device.item_id));
    }

    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let item of devices) {
      let path = item.hw_type.toLowerCase() + '/device?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, item.hw_type.toLowerCase(), 'device', item.item_id, StorDeviceFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class StorDeviceFolder extends StorSubsystemFolder {
  subsystem: string = 'device';

  async getChildren() {
    let menuItems = [];

    //console.log(Storage.technology[this.hwType])
    if (!Storage.technology[this.hwType]) {
      return [];
    }

    const storage = Storage.technology[this.hwType];
    //const storage = new Storage(this.hwType);

    if (storage.pages) {
      for (const pageKey in storage.pages) {
        switch (storage.pages[pageKey]) {
          case StoragePages.totals:
            menuItems.push(new MenuLink('Totals', this.hwType + '/device?item_id=' + this.itemId, 'device', this.itemId, true));
            break;
          case StoragePages.heatmap:
            menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap?item_id=' + this.itemId, 'heatmap', this.itemId));
            break;
          case StoragePages.configuration:
            menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration', this.itemId));
            break;
          case StoragePages.mapping:
            menuItems.push(new MenuLink('Mapping', this.hwType + '/mapping?item_id=' + this.itemId, 'mapping', this.itemId));
            break;
          case StoragePages.capacity:
            menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
            break;
          case StoragePages.healthStatus:
            menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));
            break;
          case StoragePages.copyData:
            menuItems.push(new MenuLink('Copy Data', this.hwType + '/copy-data?item_id=' + this.itemId, 'copy-data', this.itemId));
            break;
          default:
            break;
        }
      }
    }

    //if (storage.hasHeatmap()) {
    //  menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap?item_id=' + this.itemId, 'heatmap'));
    //}

    const hwTypeDefinition = Storage.technology[this.hwType];
    const subsystems = Object.keys(hwTypeDefinition['subsystems']);

    //console.log(subsystems);

    for (let childSubsystem of subsystems) {
      if (childSubsystem === "device") {
        continue; // skip device subsystem, for menu
      }

      const exceptionSubsystems = ['site', 'vdc', 'server'];

      if ((hwTypeDefinition['subsystems'][childSubsystem]['totals'] === undefined
        && hwTypeDefinition['subsystems'][childSubsystem]['totals'] === undefined)
        || (Object.keys(hwTypeDefinition['subsystems'][childSubsystem]['totals']).length === 0
          && Object.keys(hwTypeDefinition['subsystems'][childSubsystem]['single']).length === 0
          && !exceptionSubsystems.includes(childSubsystem)
        )) {
        continue;
      }

      let childSubsystemItemCheck = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem,
          parents: this.itemId !== null ? {
            parent: this.itemId
          } : undefined
        }, relations: this.itemId !== null ? {
          parents: true
        } : undefined
      });
      if (childSubsystemItemCheck) {
        const label = hwTypeDefinition.subsystems[childSubsystem].label ? hwTypeDefinition.subsystems[childSubsystem].label : childSubsystem;
        let path = this.hwType + '/' + childSubsystem + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(label, path, this.hwType, childSubsystem, this.itemId, StorSubsystemItemsFolder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class StorSubsystemItemsFolder extends StorSubsystemFolder {
  constructor(hwType: string, subsystem?: string, itemId?: string) {
    super(hwType, subsystem, itemId);
    this.subsystem = subsystem.toString();
  }

  // pages: items
  async getChildren() {
    let menuItems = [];

    //console.log(this.hwType);
    //console.log(this.subsystem);

    this.subsystem = this.subsystem.replace('Cpucore', 'cpu-core');

    //console.log(this.hwType.toUpperCase());
    //console.log(this.subsystem.toUpperCase());

    if (
      Storage.technology[this.hwType]['subsystems'][this.subsystem] ||
      Storage.technology[this.hwType]['subsystems'][this.subsystem.replace('-items', '').replace('items', '')]
    ) {
      if (this.subsystem.includes('items')) {
        const subsys = this.subsystem.replace('-items', '').replace('items', '');
        let items = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: subsys,
            parents: {
              parent: this.itemId.toString()
            }
          },
          relations: {
            parents: true
          }
        });

        items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        for (let item of items) {
          let path = this.hwType.toLowerCase() + '/' + subsys + '?item_id=' + item.item_id;
          menuItems.push(new MenuLink(item.label, path, subsys, item.item_id));
        }
        this.children = menuItems;
      } else {
        const subsystemDefinition = Storage.technology[this.hwType]['subsystems'][this.subsystem];

        // subsystem totals
        if (subsystemDefinition['totals'] && Object.keys(subsystemDefinition['totals']).length >= 1) {
          for (const page in subsystemDefinition['totals']) {
            const item = subsystemDefinition['totals'][page];
            //console.log(item);
            menuItems.push(
              new MenuLink(
                item['label'],
                this.hwType + '/' + this.subsystem + '-' + page + '?item_id=' + this.itemId,
                this.subsystem + '-totals',
                this.itemId
              )
            );
          }
        }

        // per-storage performance view (pool/port/host)
        if (this.itemId !== null && STORAGE_PERFORMANCE_SUBSYSTEMS.includes(this.subsystem)) {
          menuItems.push(
            new MenuLink(
              'Performance View',
              this.hwType + '/' + this.subsystem + '-performance?item_id=' + this.itemId,
              this.subsystem + '-performance',
              this.itemId
            )
          );
        }

        // single item folder
        if (subsystemDefinition['single'] && Object.keys(subsystemDefinition['single']).length >= 1) {
          let path = this.hwType + '/' + this.subsystem + '-items' + (this.itemId !== null ? '?ids=' + this.itemId : '');
          menuItems.push(new MenuFolder('Items', path, this.hwType, this.subsystem, this.itemId, StorSubsystemItemsFolder));
        }

        this.children = menuItems;
      }
    }

    return menuItems;
  }
}

export class StorPage extends StorAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorAbstractFolder> = StorRootFolder;
  storageGroupsRepository = getDataSource().getRepository(StorageGroup);
}

export class SimpleStorPage extends AbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorAbstractFolder> = StorRootFolder;
  storageGroupsRepository = getDataSource().getRepository(StorageGroup);
  hostCfgRepository = getDataSource().getRepository(HostCfg);
}


export class StorGlobalperformancePage extends SimpleStorPage implements HasPerformanceIngredients {
  title: string = 'Performance View';

  async buildBoxIngredients() {
    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'storage'
        }
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const devicesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

      devices = devices.filter(device => devicesIds.includes(device.item_id));
    }

    const itemIds = devices.map(device => device.item_id);
    const representativeHwType = (devices.length > 0 ? devices[0].hw_type : Object.keys(Storage.technology)[0]) as HwTypeKey;

    const storageTypeProperty: GraphTableProperty = {
      label: 'Storage Type',
      search: true,
      values: Object.fromEntries(devices.map(device => [device.item_id, {
        value: device.hw_type_entity?.label ?? device.hw_type
      }]))
    };

    const builder = new GraphBuilder(ClassKey.STORAGE, representativeHwType, 'device');
    for (const metric of storagePerformanceMetrics) {
      builder.addMetric(metric);
    }
    builder
      .addMetric('capacity_total', undefined, undefined, undefined, undefined, undefined, true)
      .addMetric('capacity_used', undefined, undefined, undefined, undefined, undefined, true)
      .addMetric('capacity_free', undefined, undefined, undefined, undefined, undefined, true)
      .addMetric('capacity_used_percent', undefined, undefined, undefined, undefined, undefined, true, true)
      .addItems(itemIds)
      .setAggregated()
      .addProperty(storageTypeProperty)
      .setFilterProperties(['Storage', 'Storage Type'])
      .addUrl();

    return { itemIds, properties: [storageTypeProperty], filterProperties: ['Storage', 'Storage Type'], builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const performanceBox = await builder.generatePerformanceBox();

    this.page = new Page(this.title, [{ title: 'Performance', content: [performanceBox] }]);
    return this.page;
  }
}

/**
 * Per-storage PerformanceBox of a single subsystem (pool/port/host) of one storage device.
 * Resolved by MenuHandler as `Stor<Subsystem>performancePage` from the page slug `<subsystem>-performance`
 * (item_id = storage device item_id).
 */
abstract class StorDeviceSubsystemPerformancePage extends SimpleStorPage implements HasPerformanceIngredients {
  abstract title: string;
  abstract subsystem: string;
  itemId: string;

  // candidate metrics, only those defined for the given hw_type + subsystem are charted
  private static readonly METRICS = ['io_rate', 'data_rate', 'resp_t'];
  private static readonly USED_PERCENT_METRIC = 'capacity_used_percent';

  async buildBoxIngredients() {
    const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    if (!device) {
      throw new NotFoundException(`Storage device ${this.itemId} not found`);
    }

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: device.hw_type,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const allowedIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), items.map(item => item.item_id));

      items = items.filter(item => allowedIds.includes(item.item_id));
    }

    const itemIds = items.map(item => item.item_id);
    const hwType = device.hw_type as HwTypeKey;

    const availableMetrics = (await MetricsWrapper.getMetrics(device.hw_type, this.subsystem)).map(metric => metric.metric);

    const builder = new GraphBuilder(ClassKey.STORAGE, hwType, this.subsystem);
    for (const metric of StorDeviceSubsystemPerformancePage.METRICS) {
      if (availableMetrics.includes(metric)) {
        builder.addMetric(metric);
      }
    }
    if (availableMetrics.includes(StorDeviceSubsystemPerformancePage.USED_PERCENT_METRIC)) {
      builder.addMetric(StorDeviceSubsystemPerformancePage.USED_PERCENT_METRIC, undefined, undefined, undefined, undefined, undefined, true, true);
    }
    builder
      .addItems(itemIds)
      .setAggregated()
      .setFilterProperties([])
      .addUrl();

    return { itemIds, properties: [], filterProperties: [], builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const performanceBox = await builder.generatePerformanceBox();

    this.page = new Page(this.title, [{ title: 'Performance', content: [performanceBox] }]);
    return this.page;
  }
}

export class StorPoolperformancePage extends StorDeviceSubsystemPerformancePage {
  title: string = 'Pool Performance View';
  subsystem: string = 'pool';
}

export class StorPortperformancePage extends StorDeviceSubsystemPerformancePage {
  title: string = 'Port Performance View';
  subsystem: string = 'port';
}

export class StorHostperformancePage extends StorDeviceSubsystemPerformancePage {
  title: string = 'Host Performance View';
  subsystem: string = 'host';
}

export class StorHeatmapPage extends SimpleStorPage {
  title: string = 'Heatmap';
  itemId: string;
  request: Request;

  async getTab(tab: string): Promise<Tab> {
    if (tab === 'pool') {
      const heatmap = new HeatmapStorage(this.request);
      return {
        title: 'Pool',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: Object.values(await heatmap.heatmapBox('pool', this.itemId ? this.itemId : undefined))
          }, {
            title: 'Table',
            content: [
              {
                type: BOX_TYPE.TextBox,
                text: "Note: Pools below the Tier IOPS limit are not considered",
                styleClass: "st"
              } as TextBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Check Settings ➡ Heatmap Tier ➡ Tiers.",
                styleClass: "st"
              } as TextBox,
              await heatmap.tableBox('pool')
            ],
          }
        ]
      };
    } else if (tab === 'volume') {
      const heatmap = new HeatmapStorage(this.request);
      return {
        title: 'Volume',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: Object.values(await heatmap.heatmapBox('volume', this.itemId ? this.itemId : undefined))
            }, {
            title: 'Table',
            content: [
              {
                type: BOX_TYPE.TextBox,
                text: "Note: Pools below the Tier IOPS limit are not considered",
                styleClass: "st"
              } as TextBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Check Settings ➡ Heatmap Tier ➡ Tiers.",
                styleClass: "st"
              } as TextBox,
              await heatmap.tableBox('volume')
            ],
          }
        ]
      };
    } else if (tab === 'capacity') {
      return {
        title: 'Capacity',
        content:
          Object.values(await (new HeatmapStorageCapacity(this.request)).gen(this.itemId || undefined))
      };
    } else {
      throw new NotFoundException();
    }
  }

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

    tabs.push({
      title: 'Pool',
      lazyContent: createLazyContentURL('storage', 'heatmap', 'pool', this.itemId)
    });

    if (!device || !excludeTabHwtype["heatmap_volume"][device.hw_type]) {
      // Volume heatmap
      tabs.push({
        title: 'Volume',
        lazyContent: createLazyContentURL('storage', 'heatmap', 'volume', this.itemId),
      });
    }
    tabs.push({
      title: 'Capacity',
      lazyContent: createLazyContentURL('storage', 'heatmap', 'capacity', this.itemId)
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class StorInactivevolumesPage extends SimpleStorPage {
  title: string = 'Volumes Inactive';
  itemId: string;

  async getPage() {
    let title = 'Volumes Inactive';

    let tabs: Tab[] = [];
    let table = new Table()
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Storage' })
      .addHeader({ value: 'Pool' })
      .addHeader({ value: 'Capacity', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
      .addHeader({ value: 'Host' });

    let volumes = await this.objectItemsRepository.find({
      where: {
        hw_type_entity: {
          class: 'storage'
        },
        subsystem: 'volume',
        createdAt: LessThan(new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000))
      }, relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const volumesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), volumes.map(volume => volume.item_id));

      volumes = volumes.filter(volume => volumesIds.includes(volume.item_id));
    }

    const monthInSec = 60 * 60 * 24 * 31;

    if (volumes.length >= 1) {
      const lastValues = await new MetricsWrapper(['capacity_total'], volumes.map(item => item.item_id)).getLastHourValueFromTable();
      const lastMonthMax = await new MetricsWrapper(['io_rate'], volumes.map(item => item.item_id)).getAvgAndMax(monthInSec);

      for (const volume of volumes) {

        if (lastMonthMax[volume.item_id] && lastMonthMax[volume.item_id]['io_rate']['max'] > 0) {
          continue;
        }

        const device = volume.parents.find(parent => parent._parent?.subsystem === 'device');
        const pool = volume.parents.find(parent => parent._parent?.subsystem === 'pool');
        const hosts = volume.parents.filter((item) => item._parent?.subsystem === 'host');

        if (device === undefined || pool === undefined) {
          continue;
        }

        table.addRow([
          { order: 0, value: volume.label, url: URL.generate(volume.hw_type, 'volume', volume.item_id) },
          { order: 1, value: device ? device._parent.label : ' ' },
          { order: 2, value: pool ? pool._parent.label : ' ' },
          { order: 3, value: lastValues[volume.item_id] ? lastValues[volume.item_id]['capacity_total'] : null },
          { order: 4, value: hosts.length >= 1 ? hosts.map(host => host._parent?.label).toString() : ' ' }
        ]);
      }
    }

    table.sortByIndex(0, false, true);
    table.setBoxExport("inactive-volumes");

    tabs.push({
      title: 'Volumes Inactive',
      content: [
        {
          type: BOX_TYPE.TextBox,
          text: 'List of volumes with zero load in the last month (volumes monitored for more than a week are displayed).'
        } as TextBox,
        table.generateBox()
      ],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class StorConfigurationPage extends SimpleStorPage {
  title: string = 'Configuration';
  itemId: string;

  async getPage() {
    let title = 'Configuration';

    let tabs: Tab[] = [];
    if (this.itemId) {
      // conf per device

      // let hwTable = new Table()
      //   .addHeader({ value: 'Configuration' })
      //   .addHeader({ value: '' });

      // const configurationDefinitions = await MetricsWrapper.getConfiguration(ClassKey.STORAGE, this.hwType, 'device');

      // if (configurationDefinitions) {
      //   const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: In(Object.keys(configurationDefinitions)) }});

      //   for (const itemProperty of itemProperties) {
      //     hwTable.addRow([
      //       { order: 0, value: configurationDefinitions[itemProperty.property_name] ? configurationDefinitions[itemProperty.property_name].label : itemProperty.property_name},
      //       { order: 1, value: itemProperty.property_value }
      //     ]);
      //   }

      // } else {
      //   const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: Not(In(['alerts', 'events', 'hs_nodes', 'hs_drives', 'hs_pd', 'hs_sds', 'hs_mdm', 'epar_remotecopy', 'epar_pool', 'epar_volumes', 'epar_ports', 'epar_disks', 'epar_cage', 'epar_psu'])) }});

      //   for (const itemProperty of itemProperties) {
      //     hwTable.addRow([
      //       { order: 0, value: itemProperty.property_name },
      //       { order: 1, value: itemProperty.property_value }
      //     ]);
      //   }
      // }

      // tabs.push({
      //   title: 'Configuration',
      //   content: [hwTable.generateBox()],
      // });

      // New Left Legend Table

      const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

      let hwTable = new Table();
      let itemProperties: ItemProperty[] = [];

      const configurationDefinitions = await MetricsWrapper.getConfiguration(ClassKey.STORAGE, device.hw_type, 'device', 'global_table');
      if (configurationDefinitions) {
        itemProperties = await this.itemPropertiesRepository.find({
          where: {
            item_id: this.itemId,
            property_name: In(Object.keys(configurationDefinitions))
          }
        });
      } else {
        itemProperties = await this.itemPropertiesRepository.find({
          where: {
            item_id: this.itemId,
            property_name: Not(In(['alerts', 'events', 'hs_nodes', 'hs_drives', 'hs_pd', 'hs_sds', 'hs_mdm', 'epar_remotecopy', 'epar_pool', 'epar_volumes', 'epar_ports', 'epar_disks', 'epar_cage', 'epar_psu']))
          }
        });
      }

      // header
      if (configurationDefinitions) {
        for (const key in configurationDefinitions) {

          if (!configurationDefinitions[key]) {
            console.warn("No configuration definition for " + key + " found");
            hwTable.addHeader({
              value: key
            });
            continue;
          }

          // prefix: UNIT_PREFIX.tebi, decimal: 1
          hwTable.addHeader({
            value: configurationDefinitions[key].label ? configurationDefinitions[key].label : key,
            unit: configurationDefinitions[key].unit ? configurationDefinitions[key].unit : undefined,
            number: configurationDefinitions[key].unit ? true : false,
            prefix: configurationDefinitions[key].defaultPrefix ? configurationDefinitions[key].defaultPrefix : undefined,
            decimal: configurationDefinitions[key].decimal ? configurationDefinitions[key].decimal : undefined
          });
        }
      } else {
        for (const itemProperty of itemProperties) {
          hwTable.addHeader({ value: configurationDefinitions[itemProperty.property_name] ? configurationDefinitions[itemProperty.property_name].label : itemProperty.property_name });
        }
      }

      // values
      let i = 0;
      let tableColumns: ITableColumn[] = [];
      if (configurationDefinitions) {
        const dict: { [key: string]: string; } = {};
        for (const itemProperty of itemProperties) {
          dict[itemProperty.property_name] = itemProperty.property_value;
        }
        for (const key in configurationDefinitions) {
          tableColumns.push({ order: i, value: dict[key] ? dict[key] : ' ' });
        }
      } else {
        for (const itemProperty of itemProperties) {
          tableColumns.push({ order: i, value: itemProperty.property_value });
          i++;
        }
      }
      hwTable.addRow(tableColumns);
      hwTable.removeEmptyColumns();

      tabs.push({
        title: 'Configuration',
        content: [
          hwTable.generatePivotBox(),
        ],
        //content: [hwTable.generateBox()],
      });

      const subsystemsConfigurations = await MetricsWrapper.getAllSubsystemConfigurations(ClassKey.STORAGE, device.hw_type, 'global_table');

      for (const subsystemConfig of subsystemsConfigurations) {

        //Parse subsystems exclusion list and skip subsystem if needed

        if (excludeTabHwtype[`configuration_${subsystemConfig.key}`] && excludeTabHwtype[`configuration_${subsystemConfig.key}`][device.hw_type]) {
          continue;
        }

        const cols = subsystemConfig ? Object.keys(subsystemConfig.config).filter(key => key !== 'name') : [];

        const itemLabel = subsystemConfig && subsystemConfig.config['name'] && subsystemConfig.config['name']['label'] ? subsystemConfig.config['name']['label'] : subsystemConfig.label;

        const parentSybsystem = subsystemConfig.parent !== null ? [subsystemConfig.parent] : [];

        const titleText: TextBox = {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: subsystemConfig.label
        };

        const items = await this.objectItemsRepository.find({
          where: {
            hw_type: device.hw_type,
            subsystem: subsystemConfig.key,
            parents: {
              parent: this.itemId
            }
          },
          relations: {
            parents: true
          }
        });

        const item_ids = items.map(item => item.item_id);

        const configurationTable = new ConfigurationTable(item_ids, cols, parentSybsystem);
        configurationTable.setItemLabel(itemLabel);
        tabs.push({
          title: subsystemConfig.label,
          content: [
            titleText,
            await configurationTable.generate()
          ]
        });

      }

      // // Config pools
      // const pools = await this.objectItemsRepository.find({
      //   relations: {
      //     parents: {
      //       _parent: true
      //     },
      //     mappings: true
      //   },
      //   where: {
      //     subsystem: 'pool',
      //     parents: {
      //       parent: this.itemId
      //     }
      //   },
      //   order: {
      //     label: 'DESC'
      //   }
      // });
      // // console.log(pools)

      // if (pools.length > 0 && !excludeTabHwtype['configuration_pool'][device.hw_type]) {

      //   const poolConfigurationDefinitions = await MetricsWrapper.getConfiguration(ClassKey.STORAGE, device.hw_type, 'pool');
      //   if (Object.keys(poolConfigurationDefinitions).length > 0) {

      //     // console.log(poolConfigurationDefinitions);


      //     let poolTable = new Table();

      //     let poolProperties: ItemProperty[] = [];
      //     poolProperties = await this.itemPropertiesRepository.find({
      //       relations: {
      //         _item: {
      //           parents: {
      //             _parent: true
      //           }
      //         }
      //       },
      //       where: {
      //         _item: {
      //           subsystem: 'pool',
      //           parents: {
      //             _parent: {
      //               item_id: this.itemId
      //             }
      //           }
      //         },
      //         property_name: In(Object.keys(poolConfigurationDefinitions))
      //       }
      //     });

      //     // header
      //     poolTable.addHeader({ value: 'Pool' });
      //     for (const key in poolConfigurationDefinitions) {
      //       // prefix: UNIT_PREFIX.tebi, decimal: 1
      //       poolTable.addHeader({
      //         value: poolConfigurationDefinitions[key].label,
      //         unit: poolConfigurationDefinitions[key].unit ? poolConfigurationDefinitions[key].unit : undefined,
      //         number: poolConfigurationDefinitions[key].unit ? true : false,
      //         prefix: poolConfigurationDefinitions[key].defaultPrefix ? poolConfigurationDefinitions[key].defaultPrefix : undefined,
      //         decimal: poolConfigurationDefinitions[key].decimal ? poolConfigurationDefinitions[key].decimal : undefined
      //       });
      //     }

      //     // values
      //     let tableColumns: ITableColumn[] = [];

      //     for (const pool of pools) {
      //       tableColumns = [];
      //       tableColumns.push({ order: 0, value: pool.label, url: URL.generate(pool.hw_type, 'pool', pool.item_id) });

      //       const dict = {};
      //       for (const itemProperty of poolProperties) {
      //         if (itemProperty._item.item_id === pool.item_id) {
      //           dict[itemProperty.property_name] = itemProperty.property_value;
      //         }
      //       }

      //       let i = 1;
      //       for (const key in poolConfigurationDefinitions) {
      //         tableColumns.push({ order: i, value: dict[key] ? dict[key] : ' ' });
      //         i++;
      //       }
      //       poolTable.addRow(tableColumns);
      //     }

      //     tabs.push({
      //       title: 'Pool',
      //       content: [poolTable.generateBox()],
      //     });
      //   }
      // }


      // Config volumes
      const volumes = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          subsystem: 'volume',
          parents: {
            parent: this.itemId
          }
        }
      });
      if (volumes.length > 0 && !excludeTabHwtype['configuration_volume_lazy'][device.hw_type]) {
        tabs.push({
          title: 'Volume',
          lazyContent: createLazyContentURL('storage', 'configuration', 'volume', this.itemId)
        });
      }
    } else {
      // global conf
      // HW
      let hwTable = new Table()
        .addHeader({ value: 'Alias name' })
        .addHeader({ value: 'Node name' })
        .addHeader({ value: 'IP' })
        .addHeader({ value: 'Model' })
        .addHeader({ value: 'Serial' })
        .addHeader({ value: 'Version' })
        .addHeader({ value: 'Mgmt URL', styleClass: TABLE_STYLE_CLASS.center })
        .addHeader({ value: 'Description' });
      let devices = (await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          parents: true
        },
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'storage'
          }
        }
      }));

      // ACL filter
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        devices = await ACLCheck.filterObjectItemsWithGroups(user.groups.map(group => group.group_id), devices);
      }
      let devicesIds = devices.map((device) => device.item_id);

      //well, unfortunately device id !== hostcfgid, hopefully this is the only hw type
      const historicalReasonsDevices = devices.filter(device => device.hw_type == "oraclezfs");
      if (historicalReasonsDevices.length) {
        devicesIds.push(...historicalReasonsDevices.map(fuDevice => fuDevice?.parents[0]?.parent));
      }

      let nodes: NodeItems = {};
      //const devicesIds = (await this.objectItemsRepository.find({ where: { subsystem: 'device' } })).map((device) => device.item_id);
      const devicesNodes = (await this.objectItemsRepository.find({ where: { subsystem: 'node', hw_type: In(['isilon', 'dothill', 'ecs', 'ddnintelliflash', 'gpfs', 'qumulo']) } })).map((device) => device.item_id);
      //console.log(devicesNodes);
      const hostcfgs = (await this.hostCfgRepository.find({ where: { hostcfg_id: In(devicesIds) } }));
      const itemsWithParents = await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          }
        },
        where: {
          subsystem: 'node',
          //hw_type: 'isilon'
          hw_type: In(['isilon', 'dothill', 'ecs', 'ddnintelliflash', 'gpfs', 'qumulo'])
        }
      });
      for (const object_items of itemsWithParents) {
        //console.log(object_items.parents);
        //let array: string[];
        //let parent: string;
        for (const data of object_items.parents) {
          //console.log(data.parent + " " + data.child);
          if (!nodes[data.parent]) {
            nodes[data.parent] = {
              childs: []
            };
          }
          //parent = data.parent;
          //array.push(data.child);
          nodes[data.parent].childs.push(data.child);
        }
        //console.log(parent);
        //console.log(array);
      }

      let itemPropertiesObj: ItemWithProperties = {};
      let itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: In(devicesIds) } });
      let itemPropertiesNode = await this.itemPropertiesRepository.find({ where: { item_id: In(devicesNodes) } });
      //console.log(itemPropertiesNode);
      for (const itemProperty of itemProperties) {
        //console.log(itemProperty);
        if (itemPropertiesObj[itemProperty.item_id]) {
          itemPropertiesObj[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
        } else {
          itemPropertiesObj[itemProperty.item_id] = {
            [itemProperty.property_name]: itemProperty.property_value,
          };
        }
      }
      for (const itemProperty of itemPropertiesNode) {
        //console.log(itemProperty);
        if (itemPropertiesObj[itemProperty.item_id]) {
          itemPropertiesObj[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
        } else {
          itemPropertiesObj[itemProperty.item_id] = {
            [itemProperty.property_name]: itemProperty.property_value,
          };
        }
      }
      //console.log(hostcfgs);
      //console.log(nodes);
      for (const hostcfg of hostcfgs) {
        //console.log(hostcfg);
        //console.log(hostcfg.hostcfg_id)
        if (itemPropertiesObj[hostcfg.hostcfg_id]) {
          if (nodes[hostcfg.hostcfg_id]) {
            for (const child of nodes[hostcfg.hostcfg_id].childs) {
              let version: string = " ";
              if (itemPropertiesObj[child]?.['version']) {
                version = itemPropertiesObj[child]['version'];
              } else if (itemPropertiesObj[hostcfg.hostcfg_id]?.['version']) {
                version = itemPropertiesObj[hostcfg.hostcfg_id]['version'];
              }
              hwTable.addRow([
                { order: 0, value: hostcfg.label, url: URL.generate(hostcfg.hw_type, 'device', hostcfg.hostcfg_id) },
                { order: 1, value: itemPropertiesObj[child]?.['label'] ?? ' ' },
                { order: 2, value: itemPropertiesObj[child]?.['host'] ?? itemPropertiesObj[child]?.['ip_address'] ?? ' ' },
                { order: 3, value: itemPropertiesObj[child]?.['model'] ?? ' ' },
                { order: 4, value: itemPropertiesObj[child]?.['serial_number'] ?? itemPropertiesObj[child]?.['serial'] ?? ' ' },
                {
                  order: 5,
                  value: version,
                },
                { order: 6, value: hostcfg.data?.['managementUrl'] ? 'link' : ' ', url: hostcfg.data?.['managementUrl'] ?? ' ' },
                { order: 7, value: hostcfg.data?.['description'] ?? ' ' },
              ]);
            }
            continue;
          }
          //console.dir(itemPropertiesObj[hostcfg.hostcfg_id]);
          let serial_number: string = " ";
          if (itemPropertiesObj[hostcfg.hostcfg_id]['serial']) {
            serial_number = itemPropertiesObj[hostcfg.hostcfg_id]['serial'];
          }
          else if (itemPropertiesObj[hostcfg.hostcfg_id]['serial_number']) {
            serial_number = itemPropertiesObj[hostcfg.hostcfg_id]['serial_number'];
          }
          let node: string = " ";
          if (itemPropertiesObj[hostcfg.hostcfg_id]['node_name']) {
            node = itemPropertiesObj[hostcfg.hostcfg_id]['node_name'];
          }
          let host: string = " ";
          //console.log(hostcfg.data);
          if (hostcfg.data.host) {
            host = hostcfg.data.host;
          }
          else if (hostcfg.data.apiHost) {
            host = hostcfg.data.apiHost;
          }
          else if (hostcfg.data.sshHost) {
            host = hostcfg.data.sshHost;
          }
          else if (hostcfg.data.node1Host || hostcfg.data.node2Host) {
            if (hostcfg.data.svpHost) {
              host = hostcfg.data.svpHost;
            }
            else {
              host = hostcfg.data.node1Host;
            }
            if (host !== hostcfg.data.node1Host) {
              host = host + " " + hostcfg.data?.node1Host;
            }
            if (host !== hostcfg.data.node2Host) {
              host = host + " " + hostcfg.data?.node2Host;
            }
          }
          hwTable.addRow([
            { order: 0, value: hostcfg.label, url: URL.generate(hostcfg.hw_type, 'device', hostcfg.hostcfg_id) },
            { order: 1, value: node },
            { order: 2, value: host },
            { order: 3, value: itemPropertiesObj[hostcfg.hostcfg_id]['model'] ? itemPropertiesObj[hostcfg.hostcfg_id]['model'] : ' ' },
            { order: 4, value: serial_number },
            {
              order: 5,
              value: itemPropertiesObj[hostcfg.hostcfg_id]['version'] ? itemPropertiesObj[hostcfg.hostcfg_id]['version'] : ' ',
            },
            { order: 6, value: hostcfg.data['managementUrl'] ? 'link' : ' ', url: hostcfg.data['managementUrl'] ? hostcfg.data['managementUrl'] : ' ' },
            { order: 7, value: hostcfg.data['description'] ? hostcfg.data['description'] : '' },
          ]);
        }
      }

      hwTable.sortByIndex(0, false, true);
      hwTable.setBoxExport("storage-configuration");

      tabs.push({
        title: 'HW',
        content: [hwTable.generateBoxWithManagement()],
      });

      tabs.push({
        title: 'Volume',
        lazyContent: createLazyContentURL('storage', 'configuration', 'volume')
      });

      tabs.push({
        title: 'Snapshot',
        lazyContent: createLazyContentURL('storage', 'configuration', 'snapshot')
      });

    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {
    if (tab === 'volume') {
      let volumes = await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          },
          mappings: true,
          tag_value_items: {
            tagValue: {
              tagLabel: true
            }
          }
        },
        where: {
          hw_type: !this.itemId
            ? In(Object.keys(Storage.technology))
            : undefined,
          subsystem: 'volume',
          parents: {
            _parent: [{
              subsystem: In(['device', 'pool', 'host']),
              parents: this.itemId ? {
                parent: this.itemId
              } : undefined
            }, {
              item_id: this.itemId ?? undefined
            }]
          }
        },
        order: {
          label: 'DESC'
        }
      });

      // ACL filter
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const volumesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), volumes.map(volume => volume.item_id));

        volumes = volumes.filter(volume => volumesIds.includes(volume.item_id));
      }
      const volumesItemIds = volumes.map(item => item.item_id);
      const dynamicVolumeTags = await TagWrapper.resolveDynamicTagsForItems(volumesItemIds, 'volume');
      const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: In(volumesItemIds) } });
      const nguidMap = Object.fromEntries(itemProperties.filter(prop => prop.property_name === 'nguid').map(prop => [prop.item_id, prop.property_value]));
      //const lastValues = await new Metrics('capacity_total', volumes.map(item => item.item_id)).getLastValueFromTable();
      const lastValues = await new MetricsWrapper(['capacity_total', 'capacity_used', 'capacity_free'], volumes.map(item => item.item_id)).getLastValuesFromTable();

      let volumeTable = new Table()
        .addHeader({ value: 'Volume' })
        .addHeader({ value: 'Storage' })
        .addHeader({ value: 'Pool' })
        .addHeader({ value: 'Capacity Total', wrappedValue: 'Capacity\nTotal', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
        .addHeader({ value: 'Capacity Used', wrappedValue: 'Capacity\nUsed', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
        .addHeader({ value: 'Capacity Free', wrappedValue: 'Capacity\nFree', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
        .addHeader({ value: 'Host' })
        .addHeader({ value: 'Volume ID' })
        .addHeader({ value: 'Volume NGUID' })
        .addHeader({ value: 'Tags', tags: true });


      for (const volume of volumes) {
        let parent_device = volume.parents.find((item) => item._parent.subsystem === 'device');
        let parent_pool = volume.parents.find((item) => item._parent.subsystem === 'pool');
        let hosts = volume.parents.filter((item) => item._parent.subsystem === 'host');

        volumeTable.addRow([
          { order: 0, value: volume.label, url: URL.generate(volume.hw_type, 'volume', volume.item_id) },
          { order: 1, value: parent_device ? parent_device._parent.label : ' ', url: parent_device ? URL.generate(parent_device._parent.hw_type, 'device', parent_device._parent.item_id) : undefined },
          {
            order: 2,
            value: parent_pool ? parent_pool._parent.label : ' ',
            url: parent_pool ? URL.generate(parent_pool._parent.hw_type, 'pool', parent_pool._parent.item_id) : undefined,
          },
          { order: 3, value: lastValues[volume.item_id] ? lastValues[volume.item_id]['capacity_total'] : null },
          { order: 4, value: lastValues[volume.item_id] ? lastValues[volume.item_id]['capacity_used'] : null },
          { order: 5, value: lastValues[volume.item_id] ? lastValues[volume.item_id]['capacity_free'] : null },
          { order: 6, value: hosts.length >= 1 ? hosts.map(host => host._parent.label).toString() : ' ' },
          { order: 7, value: volume.mappings.length >= 1 ? volume.mappings.map(mapping => mapping.wwn).toString() : ' ' },
          { order: 8, value: nguidMap[volume.item_id] ?? ' ' },
          {
            order: 9, value: Array.from(new Set([
              ...volume.tag_value_items.map(tagItem => {
                if (tagItem.tagValue.value === 'self') {
                  return tagItem.tagValue.tagLabel.label;
                } else {
                  return tagItem.tagValue.value + ':' + tagItem.tagValue.tagLabel.label;
                }
              }),
              ...(dynamicVolumeTags[volume.item_id] || []).map(t => t.category ? `${t.label}:${t.category}` : t.label)
            ]))
          }
        ]);
      }

      volumeTable.sortByIndex(0, false, true);
      volumeTable.setBoxExport("storage-volumes");

      return {
        title: 'Volume',
        content: [volumeTable.generateBox()],
      };
    }
    if (tab === 'snapshot') {
      let itemPropertiesObj: ItemWithProperties = {};
      const Deviceitems: string[] = [];
      let snapshots = (await this.objectItemsRepository.find({ where: { subsystem: 'snapshot' } }));
      if (this.request) {
        const user = await User.getUserByRequest(this.request, true);
        const snapshotIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), snapshots.map(snapshot => snapshot.item_id));
        snapshots = snapshots.filter(snapshot => snapshotIds.includes(snapshot.item_id));
      }
      const snapshotItemIds = snapshots.map(item => item.item_id);
      let itemPropertiesSnapshot = await this.itemPropertiesRepository.find({ where: { item_id: In(snapshotItemIds) }, relations: { _item: { parents: { _parent: true } } } });
      for (const itemProperty of itemPropertiesSnapshot) {
        if (itemPropertiesObj[itemProperty.item_id]) {
          itemPropertiesObj[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
        } else {
          itemPropertiesObj[itemProperty.item_id] = {
            [itemProperty.property_name]: itemProperty.property_value,
          };
        }
        if (itemProperty._item?.parents?.length) {
          const parentLabel = itemProperty._item.parents[0]._parent?.label;
          const parentId = itemProperty._item.parents[0]._parent?.item_id;
          const hwType = itemProperty._item.parents[0]._parent?.hw_type;
          if (parentLabel) {
            itemPropertiesObj[itemProperty.item_id]['device'] = parentLabel;
          }
          if (parentId) {
            itemPropertiesObj[itemProperty.item_id]['device_uid'] = parentId;
            if (!Deviceitems.includes(parentId)) {
              Deviceitems.push(parentId);
            }
          }
          if (hwType) {
            itemPropertiesObj[itemProperty.item_id]['hw_type'] = hwType;
          }
        }
      }
      let snapshotTable = new Table()
        .addHeader({ value: 'Snapshot' })
        .addHeader({ value: 'Storage' })
        .addHeader({ value: 'Source Volume' })
        .addHeader({ value: 'Status' })
        .addHeader({ value: 'Logical Size', wrappedValue: 'Logical\nSize', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
        .addHeader({ value: 'Physical Used', wrappedValue: 'Physical\nUsed', unit: UNIT.bytes, number: true, decimal: 0, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
        .addHeader({ value: 'Start Time' });
      for (const key in itemPropertiesObj) {
        snapshotTable.addRow([
          { order: 1, value: itemPropertiesObj[key]?.['name'] ?? ' ' },
          { order: 2, value: itemPropertiesObj[key]?.['device'] ?? ' ', url: itemPropertiesObj[key]?.['device'] ? URL.generate(itemPropertiesObj[key]?.['hw_type'], 'device', itemPropertiesObj[key]?.['device_uid']) : undefined },
          { order: 3, value: itemPropertiesObj[key]?.['source_volume'] ?? ' ' },
          { order: 4, value: itemPropertiesObj[key]?.['status'] ?? ' ' },
          { order: 5, value: itemPropertiesObj[key]?.['logical_capacity_total'] ?? ' ' },
          { order: 6, value: itemPropertiesObj[key]?.['physical_capacity_used'] ?? ' ' },
          { order: 7, value: itemPropertiesObj[key]?.['start_time'] ?? ' ' },
        ]);
      }
      return {
        title: 'Snapshot',
        content: [snapshotTable.generateBox()],
      };
    }
    throw new NotFoundException();
  }
}



/* export class StorVolumestopPage extends SimpleStorPage {
  title: string = 'Volumes TOP';

  async getPage() {
    let tabs: Tab[] = [];

    // custom
    const customTop = CustomTop.generateRequestBox(
      'storage',
      'volume',
      ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w'],
      ['device', 'pool'],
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
} */

export class StorTopPage extends SimpleStorPage {
  title: string = 'TOP';

  async getPage() {
    let tabs: Tab[] = [];

    const customVolumeTop = CustomTop.generateRequestBox(
      'storage',
      'volume',
      ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w'],
      ['device', 'pool'],
      undefined,
      true,
      true
    );

    const customHostTop = CustomTop.generateRequestBox(
      'storage',
      'host',
      ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w'],
      ['device'],
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Volume',
      content: [customVolumeTop],
    });

    tabs.push({
      title: 'Host',
      content: [customHostTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

/* export class StorHoststopPage extends SimpleStorPage {
  title: string = 'Hosts TOP';

  async getPage() {
    let tabs: Tab[] = [];

    // custom
    const customTop = CustomTop.generateRequestBox(
      'storage',
      'host',
      ['io_rate', 'read_io', 'write_io', 'data_rate', 'read', 'write', 'resp_t', 'resp_t_r', 'resp_t_w'],
      ['device'],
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
} */

export class StorHistoricalreportsPage extends SimpleStorPage {
  async getPage() {
    return await generateHistoricalReportPage(this.request, 'storage', 'device');
  }
}

export class StorMappingPage extends SimpleStorPage {
  title: string = 'Mapping';
  itemId: string;

  async getPage() {
    let title = 'Mapping';

    let tabs: Tab[] = [];

    let hosts = await this.objectItemsRepository.find({
      relations: {
        children: {
          _child: true
        },
        parents: {
          _parent: true
        },
        hw_type_entity: true
      },
      where: {
        hw_type_entity: {
          class: ClassKey.STORAGE
        },
        subsystem: 'host',
        parents: {
          _parent: {
            subsystem: 'device',
            item_id: this.itemId ? this.itemId : undefined
          }
        },
        children: {
          _child: {
            subsystem: 'volume'
          }
        }
      }
    });

    // Mapping table
    let mapping = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Storage' })
      .addHeader({ value: 'Volume', trim: false });

    let volumeIds: string[] = [];
    for (const host of hosts) {
      const volumes = host.children.filter(child => child._child.subsystem === 'volume');
      volumeIds = volumeIds.concat(volumes.map(v => v.child));
    }

    // ACL filter
    volumeIds = await ACLCheck.filterItemsWithRequest(this.request, volumeIds);

    for (const host of hosts) {
      const storage = host.parents.find(parent => parent._parent.subsystem === 'device');
      const volumes = host.children.filter(child => child._child.subsystem === 'volume' && volumeIds.includes(child.child));
      const volumesUrlList = volumes.map(volume => URL.generate(volume._child.hw_type, 'volume', volume._child.item_id));
      const volumesList = volumes.map(volume => volume._child.label);

      if (volumes.length === 0) {
        continue;
      }

      mapping.addRow([
        { order: 0, value: host.label, url: URL.generate(host.hw_type, 'host', host.item_id) },
        { order: 1, value: storage ? storage._parent.label : 'undefined', url: storage ? URL.generate(storage._parent.hw_type, 'device', storage._parent.item_id) : undefined },
        { order: 2, value: volumesList, url: volumesUrlList }
      ]);
    }

    mapping.setOrientation('vertical');
    mapping.sortByIndex(0, false, true);
    mapping.setBoxExport("mapping");

    tabs.push({
      title: 'Hosts',
      content: [mapping.generateBox()],
    });

    // Reverse mapping table
    let mapping_hosts = new Table()
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Storage' })
      .addHeader({ value: 'Host', trim: false });

    let volumeRows: any = {};

    for (const host of hosts) {
      const storage = host.parents.find(parent => parent._parent.subsystem === 'device');
      const volumes = host.children.filter(child => child._child.subsystem === 'volume' && volumeIds.includes(child.child));

      for (const volume of volumes) {
        if (!volumeRows[volume._child.item_id]) {
          volumeRows[volume._child.item_id] = {
            volume: volume,
            storage: storage,
            hosts: []
          };
        }

        volumeRows[volume._child.item_id].hosts.push(host);
      }
    }

    for (const volumeId in volumeRows) {
      const volumeRow = volumeRows[volumeId];
      const volume = volumeRow.volume;
      const storage = volumeRow.storage;
      const hostsList = volumeRow.hosts.map((host: any) => host.label);
      const hostsUrlList = volumeRow.hosts.map((host: any) => URL.generate(host.hw_type, 'host', host.item_id));

      if (volumeRow.hosts.length === 0) {
        continue;
      }

      mapping_hosts.addRow([
        { order: 0, value: volume._child.label, url: URL.generate(volume._child.hw_type, 'volume', volume._child.item_id) },
        { order: 1, value: storage ? storage._parent.label : 'undefined', url: storage ? URL.generate(storage._parent.hw_type, 'device', storage._parent.item_id) : undefined },
        { order: 2, value: hostsList, url: hostsUrlList }
      ]);
    }

    mapping_hosts.setOrientation('vertical');
    mapping_hosts.sortByIndex(0, false, true);
    mapping_hosts.setBoxExport("mapping_hosts");

    tabs.push({
      title: 'Volumes',
      content: [mapping_hosts.generateBox()],
    });

    // Managed disk tab
    const managedDiskTab = await this.getManagedDiskTab(volumeRows);
    if (managedDiskTab) {
      tabs.push(managedDiskTab);
    }

    if (this.itemId) {
      const isFree = !((await License.checkTechnology('storage')) || (await License.checkTechnology('san')));
      if (isFree) {
        tabs.push({
          title: 'Topology',
          content: [
            Topology.getTopologyLicenseBox('SAN or Storage')
          ],
        });
      } else {

        let topologies: TopologyRequestItem[] = [];
        const topologyDefinitions = MetricsWrapper.getTopologies(ClassKey.STORAGE);
        for (const topologyKey in topologyDefinitions) {
          const topologyValue = topologyDefinitions[topologyKey];
          topologies.push({
            label: typeof topologyValue === 'string' ? topologyValue : topologyValue.label,
            type: topologyKey as TopologyType,
            item_id: this.itemId
          });
        }

        tabs.push({
          title: 'Topology',
          content: [
            {
              type: BOX_TYPE.TopologyRequestBox,
              topologies: topologies,
            } as TopologyRequestBox
          ],
        });
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  /**
   * Finds item_ids of a subsystem under the device, then reloads them by item_id with the
   * full `parents` relation. Filtering and eager-loading the *same* relation in one find()
   * only hydrates the relation rows that satisfied the where clause (TypeORM joins the
   * relation once and applies the filter to it), which would silently drop e.g. the pool
   * parent of an mdisk when we filter that same `parents` relation down to subsystem='device'.
   * Doing it in two passes keeps the device-scoping while loading every parent row.
   */
  private async findItemsUnderDevice(subsystem: string): Promise<ObjectItem[]> {
    const candidates = await this.objectItemsRepository.find({
      select: { item_id: true },
      relations: {
        parents: {
          _parent: true
        }
      },
      where: {
        hw_type: 'swiz',
        subsystem,
        parents: {
          _parent: {
            subsystem: 'device',
            item_id: this.itemId ? this.itemId : undefined
          }
        }
      }
    });

    if (candidates.length === 0) {
      return [];
    }

    return this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true
        }
      },
      where: {
        item_id: In(candidates.map(item => item.item_id))
      }
    });
  }

  /**
   * "Drives" tab: one row per (mdisk, volume) pair for every volume in that mdisk's pool
   * (SVC/Storwize stripes volume extents across all mdisks of a pool, so a volume isn't tied
   * to one specific mdisk — this rollup is a deliberate simplification). The Drive column is
   * a rollup of the mdisk's own member drives, since RC/FC/IO group/node/hosts are properties
   * of the volume, not of any one physical drive, and repeating a volume row per drive would
   * just duplicate it with no extra information. mdisks with no volumes in their pool still
   * get one fallback row so their data isn't dropped.
   */
  private async getManagedDiskTab(volumeRows: any): Promise<Tab | null> {
    // The Managed disk tab is swiz-specific for now: other hw_types either don't expose
    // an mdisk subsystem at all, or will need their own, differently-shaped table later.
    const mdisks = await this.findItemsUnderDevice('mdisk');

    if (mdisks.length === 0) {
      return null;
    }

    // all volumes of the device with their pool/io_group parents (independent of host mapping)
    const allVolumes = await this.findItemsUnderDevice('volume');

    let allowedVolumeIds = await ACLCheck.filterItemsWithRequest(this.request, allVolumes.map(v => v.item_id));
    const allowedVolumes = allVolumes.filter(v => allowedVolumeIds.includes(v.item_id));

    const nodes = await this.findItemsUnderDevice('node');

    // Remote Copy relationships touching any of the device's volumes
    const rcByVolume: { [item_id: string]: Set<string>; } = {};
    if (allowedVolumeIds.length > 0) {
      const mirrorRelRepository = getDataSource().getRepository(HealthStatusMirrorRel);
      const mirrorRels = await mirrorRelRepository.find({
        relations: {
          _sourceMirror: { _item: true },
          _targetMirror: { _item: true },
        },
        where: [
          { _sourceMirror: { item_id: In(allowedVolumeIds) } },
          { _targetMirror: { item_id: In(allowedVolumeIds) } }
        ]
      });
      for (const mirror of HealthStatusMirrorService.mapMirrors(mirrorRels)) {
        // type_state carries the actual state/severity (e.g. "metro / inconsistent_stopped")
        // and must always be shown; the consistency group name alone would hide it.
        const label = mirror.type_state
          ? (mirror.consistency_group_label ? `${mirror.type_state} (${mirror.consistency_group_label})` : mirror.type_state)
          : (mirror.consistency_group_label || 'Remote Copy');
        for (const volId of [mirror.source_item_id, mirror.target_item_id]) {
          if (volId) {
            (rcByVolume[volId] = rcByVolume[volId] || new Set()).add(label);
          }
        }
      }
    }

    // FlashCopy relationships touching any of the device's volumes
    const fcByVolume: { [item_id: string]: Set<string>; } = {};
    if (allowedVolumeIds.length > 0) {
      const snapshotRepository = getDataSource().getRepository(SnapshotEntity);
      const snapshots = await snapshotRepository.find({
        where: [
          { source_item_id: In(allowedVolumeIds) },
          { target_item_id: In(allowedVolumeIds) }
        ]
      });
      for (const snapshot of snapshots) {
        const label = snapshot.name || snapshot.group || 'FlashCopy';
        for (const volId of [snapshot.source_item_id, snapshot.target_item_id]) {
          if (volId) {
            (fcByVolume[volId] = fcByVolume[volId] || new Set()).add(label);
          }
        }
      }
    }

    // group volumes by pool
    const volumesByPool: { [pool_item_id: string]: ObjectItem[]; } = {};
    for (const volume of allowedVolumes) {
      const pool = volume.parents.find(parent => parent._parent.subsystem === 'pool');
      if (pool) {
        (volumesByPool[pool.parent] = volumesByPool[pool.parent] || []).push(volume);
      }
    }

    // group nodes by IO group
    const nodesByIoGroup: { [io_group_item_id: string]: ObjectItem[]; } = {};
    for (const node of nodes) {
      const ioGroup = node.parents.find(parent => parent._parent.subsystem === 'io_group');
      if (ioGroup) {
        (nodesByIoGroup[ioGroup.parent] = nodesByIoGroup[ioGroup.parent] || []).push(node);
      }
    }

    // drives backing each mdisk (SVC/Storwize "Disk" column: the physical member drives
    // of the array, distinct from the mdisk itself)
    const drives = await this.findItemsUnderDevice('drive');
    const drivesByMdisk: { [mdisk_item_id: string]: ObjectItem[]; } = {};
    for (const drive of drives) {
      const mdisk = drive.parents.find(parent => parent._parent.subsystem === 'mdisk');
      if (mdisk) {
        (drivesByMdisk[mdisk.parent] = drivesByMdisk[mdisk.parent] || []).push(drive);
      }
    }
    for (const mdiskDrives of Object.values(drivesByMdisk)) {
      mdiskDrives.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    }

    const managedDiskTable = new Table()
      .addHeader({ value: 'Drives', trim: false })
      .addHeader({ value: 'Managed disk' })
      .addHeader({ value: 'Pool' })
      .addHeader({ value: 'Volume', trim: false })
      .addHeader({ value: 'IO group' })
      .addHeader({ value: 'Node 1' })
      .addHeader({ value: 'Node 2' })
      .addHeader({ value: 'Remote Copy', trim: false })
      .addHeader({ value: 'Flash Copy', trim: false })
      .addHeader({ value: 'Hosts', trim: false });

    const addRow = (mdisk: ObjectItem, mdiskDrives: ObjectItem[], pool: ObjectItem['parents'][number] | undefined, volume: ObjectItem | undefined) => {
      const ioGroup = volume?.parents.find(parent => parent._parent.subsystem === 'io_group');
      const ioGroupNodes = ioGroup
        ? (nodesByIoGroup[ioGroup.parent] || []).slice().sort((a, b) => a.label.localeCompare(b.label))
        : [];
      const node1 = ioGroupNodes[0];
      const node2 = ioGroupNodes[1];
      const hosts = volume ? (volumeRows[volume.item_id]?.hosts || []) : [];
      const rc = volume ? [...(rcByVolume[volume.item_id] || [])] : [];
      const fc = volume ? [...(fcByVolume[volume.item_id] || [])] : [];

      managedDiskTable.addRow([
        // mdisks without member drives (e.g. external mdisks) must not produce an empty list – the table is sorted by this column
        mdiskDrives.length > 0
          ? { order: 0, value: mdiskDrives.map(drive => drive.label), url: mdiskDrives.map(drive => URL.generate(drive.hw_type, 'drive', drive.item_id)) }
          : { order: 0, value: ' ' },
        { order: 1, value: mdisk.label, url: URL.generate(mdisk.hw_type, 'mdisk', mdisk.item_id) },
        { order: 2, value: pool ? pool._parent.label : ' ', url: pool ? URL.generate(pool._parent.hw_type, 'pool', pool._parent.item_id) : undefined },
        { order: 3, value: volume ? volume.label : ' ', url: volume ? URL.generate(volume.hw_type, 'volume', volume.item_id) : undefined },
        { order: 4, value: ioGroup ? ioGroup._parent.label : ' ', url: ioGroup ? URL.generate(ioGroup._parent.hw_type, 'io_group', ioGroup._parent.item_id) : undefined },
        { order: 5, value: node1 ? node1.label : ' ', url: node1 ? URL.generate(node1.hw_type, 'node', node1.item_id) : undefined },
        { order: 6, value: node2 ? node2.label : ' ', url: node2 ? URL.generate(node2.hw_type, 'node', node2.item_id) : undefined },
        { order: 7, value: rc },
        { order: 8, value: fc },
        { order: 9, value: hosts.map(host => host.label), url: hosts.map(host => URL.generate(host.hw_type, 'host', host.item_id)) },
      ]);
    };

    for (const mdisk of mdisks) {
      const pool = mdisk.parents.find(parent => parent._parent.subsystem === 'pool');
      const poolVolumes = pool ? (volumesByPool[pool.parent] || []) : [];
      const mdiskDrives = drivesByMdisk[mdisk.item_id] || [];

      if (poolVolumes.length === 0) {
        addRow(mdisk, mdiskDrives, pool, undefined);
        continue;
      }
      for (const volume of poolVolumes) {
        addRow(mdisk, mdiskDrives, pool, volume);
      }
    }

    managedDiskTable.setOrientation('vertical');
    managedDiskTable.sortByIndex(0, false, true);
    managedDiskTable.setBoxExport("mapping_managed_disk");

    return {
      title: 'Drives',
      content: [managedDiskTable.generateBox()],
    };
  }
}

export class StorSantopologyPage extends SimpleStorPage {
  title: string = 'SAN Topology';

  async getPage() {
    let title = 'SAN Topology';
    let tabs: Tab[] = [];

    const isFree = !((await License.checkTechnology('storage')) || (await License.checkTechnology('san')));
    if (isFree) {
      return {
        title: title,
        tabs: [
          {
            title: 'Topology',
            content: [
              Topology.getTopologyLicenseBox('SAN or Storage')
            ],
          }
        ]
      };
    }

    let topologies: TopologyRequestItem[] = [];

    const topologyDefinitions = MetricsWrapper.getTopologies(ClassKey.STORAGE);
    for (const topologyKey in topologyDefinitions) {
      const topologyValue = topologyDefinitions[topologyKey];
      topologies.push({
        label: typeof topologyValue === 'string' ? topologyValue : topologyValue.label,
        type: topologyKey as TopologyType,
      });
    }

    tabs.push({
      title: 'Topology',
      content: [
        {
          type: BOX_TYPE.TopologyRequestBox,
          topologies: topologies
        } as TopologyRequestBox
      ],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class StorHealthstatusPage extends SimpleStorPage {
  title: string = 'Health Status';

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    if (this.itemId) {
      /*const originalGetPage = this.getPage.bind(this);
      this.getPage = async () => {
        const page = await originalGetPage();
        const timeline = await HealthStatusTimeLineTabFactory.createAllTypesForItemIdSeperateInSubTabs(this.itemId);
        if (page.tabs?.length >= 1) {
          page.tabs.splice(1, 0, timeline);
        } else {
          page.tabs = [timeline];
        }
        return page;
      };*/
    }
  }

  async getPage() {
    let title = 'Health Status';

    let tabs: Tab[] = [];
    if (this.itemId) {
      // hs per device
      const hs = new HealthStatus().setAcl(this.request);
      let healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });

      const mirrorBox = await new HealthStatus().setAcl(this.request).getMirrorsById(this.itemId);
      if (mirrorBox) {
        tabs.push({
          title: 'Mirrors',
          content: [await mirrorBox],
        });
      }

      const snapshotBox = await new HealthStatus().setAcl(this.request).getSnapshotsById(this.itemId);
      if (snapshotBox) {
        tabs.push({
          title: 'Snapshots',
          content: [await snapshotBox],
        });
      }

    } else {
      // global hs
      const hs = new HealthStatus().setAcl(this.request);
      const ds = await hs.getGlobalStatus(ClassKey.STORAGE, undefined, undefined);
      let healthStatus = hs.getGlobalStatusHsBox('all', ds);
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });

      let healthStatusHistory = new HealthStatus().setAcl(this.request).getHistory(ClassKey.STORAGE, 'device', undefined, "Device");
      tabs.push({
        title: 'History',
        content: [await healthStatusHistory],
      });

      tabs.push({
        title: 'Mirrors',
        content: [new HealthStatus().setAcl(this.request).getMirrors()],
      });

      tabs.push({
        title: 'Snapshots',
        content: [new HealthStatus().setAcl(this.request).getSnapshots()],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class StorCopydataPage extends SimpleStorPage {
  title: string = 'Copy Data';

  /* async getPage() {
    let title = 'Copy Data';

    let tabs: Tab[] = [];
    if (this.itemId) {
      // hs per device
      let healthStatus = HealthStatus.getGlobalStatusTable('all', await (new HealthStatus().setAcl(this.request)).getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
      tabs.push({
        title: 'Copy Data',
        content: [await healthStatus],
      });

      const mirrorBox = await new HealthStatus().setAcl(this.request).getMirrorsById(this.itemId);
      if (mirrorBox) {
        tabs.push({
          title: 'Mirrors',
          content: [await mirrorBox],
        });
      }

    } else {
      // global hs
      let healthStatus = HealthStatus.getGlobalStatusTable('all', await (new HealthStatus().setAcl(this.request)).getGlobalStatus(ClassKey.STORAGE, undefined, undefined));
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });

      let healthStatusHistory = new HealthStatus().setAcl(this.request).getHistory(ClassKey.STORAGE, 'device', undefined, "Device");
      tabs.push({
        title: 'History',
        content: [await healthStatusHistory],
      });

      tabs.push({
        title: 'Mirrors',
        content: [new HealthStatus().setAcl(this.request).getMirrors()],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  } */

}

export class StorOverviewPage extends SimpleStorPage {
  title: string = 'Overview';
  itemId: string;

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('storage');
    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'storage'
        }
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const devicesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

      devices = devices.filter(device => devicesIds.includes(device.item_id));
    }

    overview.addCategory('Storage', devices.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Storage',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class StorTotalPage extends SimpleStorPage {
  title: string = 'Totals';
  itemId: string;

  async getPage() {
    let title = 'Totals';

    let tabs: Tab[] = [];
    let devicesIds: string[] = [];
    let portsIds: string[] = [];
    if (this.itemId) {
      // sgroup check
      const sgroup = await this.storageGroupsRepository.findOne({
        where: {
          storage_group_id: this.itemId.toString()
        },
        relations: {
          storage_group_devices: true
        }
      });
      if (sgroup) {
        devicesIds = sgroup.storage_group_devices.map(device => device.item_id);
      }
    } else {
      // global total
      devicesIds = (await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true
        },
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'storage'
          }
        }
      })).map((item) => item.item_id);
    }

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      devicesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devicesIds);
    }

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.io_rate,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
              label: 'IOPS',
            },
          ],
          uuids: devicesIds,
          aggregated: true,
          label: 'Device'
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.data_rate,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
              label: 'Data',
            },
          ],
          uuids: devicesIds,
          aggregated: true,
          label: 'Device'
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.resp_t,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              label: 'Latency',
            },
          ],
          uuids: devicesIds,
          aggregated: true,
          label: 'Device'
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.capacity_used,
              defaultPrecision: 0,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
              label: 'Used',
            },
          ],
          uuids: devicesIds,
          aggregated: true,
          label: 'Device'
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.capacity_used_percent,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              label: 'Used',
            },
          ],
          uuids: devicesIds,
          aggregated: true,
          label: 'Device'
        } as FourGraphBox,
      ],
    });

    // ports supported SFP
    portsIds = (await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      },
      where: {
        subsystem: In(['port']),
        hw_type: In(['swiz', 'ds8k']),
        hw_type_entity: {
          class: 'storage'
        },
        parents: {
          parent: In(devicesIds)
        }
      }
    })).map((item) => item.item_id);

    if (portsIds.length > 0) {
      tabs.push({
        title: 'SFP Power Rx',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.sfp_power_rx,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                label: 'SFP Power Rx',
              },
            ],
            uuids: portsIds,
            parent: {
              label: "Storage",
              subsystem: "device",
            },
            aggregated: true,
            skipNull: true,
            label: 'Port',
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'SFP Power Tx',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.sfp_power_tx,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                label: 'SFP Power Tx',
              },
            ],
            parent: {
              label: "Storage",
              subsystem: "device",
            },
            uuids: portsIds,
            aggregated: true,
            skipNull: true,
            label: 'Port',
          } as FourGraphBox,
        ],
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class StorDevicetotalPage extends SimpleStorPage {
  title: string = 'Totals';
  itemId: string;

  async getPage() {
    let title = 'Totals';

    let tabs: Tab[] = [];

    const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    if (!device) return new Page('Totals', []);

    const metricsRepository = getDataSource().getRepository("metrics.metrics_" + device.hw_type + "_" + device.subsystem);
    const columns = metricsRepository.metadata.columns.map((column) => {
      return column.propertyName;
    });

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    if (columns.includes("io_rate")) {
      tabs.push({
        title: 'IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.io_rate,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                label: 'IOPS',
                color: Color.metric.primary
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (columns.includes("read_io") && columns.includes("write_io")) {
      tabs.push({
        title: 'IO R/W',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.read_io,
                type: CHART_TYPE.line,
                stacked: false,
                order: 1,
                label: 'Read IO',
                color: Color.metric.iops.read
              },
              {
                ...Storage.metrics.write_io,
                type: CHART_TYPE.line,
                stacked: false,
                order: -1,
                label: 'Write IO',
                color: Color.metric.iops.write
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (columns.includes("data_rate")) {
      tabs.push({
        title: 'Data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.data_rate,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                label: 'Data',
                color: Color.metric.data.throughput.write
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (columns.includes("read") && columns.includes("write")) {
      tabs.push({
        title: 'Data R/W',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.read,
                type: CHART_TYPE.line,
                stacked: false,
                order: 1,
                label: 'Read',
                color: Color.metric.data.throughput.read
              },
              {
                ...Storage.metrics.write,
                type: CHART_TYPE.line,
                stacked: false,
                order: -1,
                label: 'Write',
                color: Color.metric.data.throughput.write
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (columns.includes("resp_t")) {
      tabs.push({
        title: 'Latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.resp_t,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                label: 'Latency',
                color: Color.metric.data.latency.write
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (columns.includes("resp_t_r") && columns.includes("resp_t_w")) {
      tabs.push({
        title: 'Latency R/W',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                ...Storage.metrics.resp_t_r,
                type: CHART_TYPE.line,
                stacked: false,
                order: 1,
                label: 'Latency Read',
                color: Color.metric.data.latency.read
              },
              {
                ...Storage.metrics.resp_t_w,
                type: CHART_TYPE.line,
                stacked: false,
                order: -1,
                label: 'Latency Write',
                color: Color.metric.data.latency.write
              },
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    const deviceSubsystem: IStorageSubsystem | undefined = Storage.technology[device.hw_type]?.['subsystems']?.['device'];

    // A hw_type can group its capacity tabs into a "capacity" tab with subTabs in its
    // device single definition - the generic Capacity / Capacity used % tabs then go in
    // as its first subtabs instead of being separate tabs
    const capacityTabs: { tab: Tab, subTab: Pick<SubTab, 'title' | 'tabId'> }[] = [];

    if (columns.includes("capacity_used") && columns.includes("capacity_free")) {
      capacityTabs.push({
        subTab: { title: 'Total', tabId: 'storage-device-capacity-total' },
        tab: {
          title: 'Capacity',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                {
                  ...Storage.metrics.capacity_used,
                  defaultPrecision: 0,
                  type: CHART_TYPE.area,
                  stacked: true,
                  order: 0,
                  label: 'Used',
                  color: Color.metric.data.capacity.used
                },
                {
                  ...Storage.metrics.capacity_free,
                  defaultPrecision: 0,
                  type: CHART_TYPE.area,
                  stacked: true,
                  order: 1,
                  label: 'Free',
                  color: Color.metric.data.capacity.free
                }
                // {
                //   ...Storage.metrics.capacity_total,
                //   defaultPrecision: 0,
                //   type: CHART_TYPE.line,
                //   stacked: false,
                //   order: 2,
                //   label: 'Total',
                //   color: Color.palette.black
                // },
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        },
      });
    }

    if (columns.includes("capacity_used_percent")) {
      capacityTabs.push({
        subTab: { title: 'Used %', tabId: 'storage-device-capacity-used-percent' },
        tab: {
          title: 'Capacity used %',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                {
                  ...Storage.metrics.capacity_used_percent,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                  label: 'Used %',
                  color: Color.metric.data.capacity.used
                },
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        },
      });
    }

    const capacityGrouped = !!deviceSubsystem?.single?.['capacity']?.subTabs;
    if (!capacityGrouped) {
      tabs.push(...capacityTabs.map((capacityTab) => capacityTab.tab));
    }

    // custom device pages
    for (const [tabIndex, tab] of Object.entries(deviceSubsystem?.single ?? {})) {
      if (tab.subTabs) {
        // tabIds keep dashboard items pointing at the right subtab, see DashboardWrapper.TAB_MOVED
        const genericSubTabs: SubTab[] = tabIndex === 'capacity'
          ? capacityTabs.map((capacityTab) => ({ ...capacityTab.tab, ...capacityTab.subTab }))
          : [];
        tabs.push({
          title: tab.label,
          tabId: `storage-device-${tabIndex}`,
          content: [],
          subTabs: [
            ...genericSubTabs,
            ...tab.subTabs.map((subTab, index) => ({
              title: subTab.label,
              tabId: `storage-device-${tabIndex}-${subTab.tabId ?? index}`,
              content: [
                {
                  type: BOX_TYPE.FourGraphBox,
                  metrics: subTab.metrics,
                  uuids: [this.itemId],
                  aggregated: false,
                } as FourGraphBox,
              ],
            })),
          ],
        });
        continue;
      }

      tabs.push({
        title: tab.label,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: tab.metrics,
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class StorDevicePage extends StorDevicetotalPage { };

export class StorCapacityPage extends SimpleStorPage {
  title: string = 'Capacity';

  async getPage() {
    let title = 'Capacity';

    const user = await User.getUserByRequest(this.request);
    const timezone = user ? user.timezone : 'Etc/UTC';

    let tabs: Tab[] = [];
    if (this.itemId) {

      let poolsIds: string[] = [];
      let pools: ObjectItem[] = [];

      const device = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

      // sgroup check
      const sgroup = await this.storageGroupsRepository.findOne({
        where: {
          storage_group_id: this.itemId.toString()
        },
        relations: {
          storage_group_devices: {
            _item: true
          }
        }
      });
      if (sgroup) {
        // per storage group

        const devicesIds = sgroup.storage_group_devices.map(device => device.item_id);

        tabs.push({
          title: 'Total',
          tabId: 'storage-group-device-capacity',
          content:
            await new CapacityTableBuilder("storage-group-devices", "device", this.request)
              .setItemLabel("Device")
              .addItems(devicesIds)
              .addDefaultMetrics()
              .addGrowth()
              .addPrediction(true)
              .addUsed()
              .addTotal()
              .generateContentWithPredictions()
        });

        pools = await this.objectItemsRepository.find({
          relations: {
            parents: {
              _parent: true
            }
          },
          where: {
            subsystem: 'pool',
            parents: {
              parent: In(devicesIds)
            }
          }
        });
        poolsIds = pools.map((pool) => pool.item_id);

      } else {
        pools = await this.objectItemsRepository.find({
          relations: {
            parents: {
              _parent: true
            }
          },
          where: {
            subsystem: 'pool',
            parents: {
              parent: this.itemId
            }
          }
        });
        poolsIds = pools.map((pool) => pool.item_id);
      }
      // per device capacity table
      if (device && !excludeTabHwtype["capacity_pool"][device.hw_type]) {
        const capacityTableBuilder = new CapacityTableBuilder("device-pools", "pool", this.request)
          .setItemLabel("Pool")
          .addItems(poolsIds)
          .addDefaultMetrics()
          .useDedupe()
          .addGrowth()
          .addPrediction()
          .addUsed()
          .addTotal()
          .addUrl();

        if (!sgroup) {
          capacityTableBuilder.setSumPredictionId(this.itemId);
        }

        tabs.push({
          title: 'Pool',
          tabId: 'pool-capacity',
          content: await capacityTableBuilder.generateContentWithPredictions()
        });
      }
    } else {

      // global capacity
      // let devices:ObjectItem[] = [];
      let devices = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true
        },
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'storage'
          }
        }
      });

      const user = this.request ? await User.getUserByRequest(this.request, true) : null;

      // ACL filter
      if (this.request && user) {
        const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map((device) => device.item_id));

        devices = devices.filter(device => ids.includes(device.item_id));
      }

      let devicesIds = devices.map((device) => device.item_id);
      const deviceCapacityTable = new CapacityTableBuilder("global-devices", "device", this.request)
        .setItemLabel("Device")
        .addItems(devicesIds)
        .addDefaultMetrics()
        .addVirtualMetrics()
        .useDedupe()
        .addGrowth()
        .addPrediction()
        .addUsed()
        .addTotal();

      tabs.push({
        title: 'Total',
        tabId: 'device-capacity',
        content:
          //[ await deviceCapacityTable.generateBox()]
          await deviceCapacityTable.generateContentWithPredictions()
      });

      // pool capacity
      // let pools:ObjectItem[] = [];
      let pools = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          parents: {
            _parent: true
          }
        },
        where: [{
          subsystem: In(['pool', 'site']),
          hw_type: Not("3par"),
          hw_type_entity: {
            class: 'storage'
          },
          parents: {
            _parent: {
              subsystem: 'device'
            }
          }
        }, {
          subsystem: "tier",
          hw_type: "3par",
          hw_type_entity: {
            class: 'storage'
          },
          parents: {
            _parent: {
              subsystem: 'device'
            }
          }
        }]
      });

      // ACL filter
      if (this.request && user) {
        const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), pools.map((pool) => pool.item_id));

        pools = pools.filter(pool => ids.includes(pool.item_id));
      }

      // allPools.forEach(async pool => {
      //   // ACL check
      //   const status = await ACLCheck.getHwTypeStatus(groupIds, pool.hw_type);
      //   //console.debug("Device: " + device.label + ", status: " + status);
      //   if (status === ITEM_STATUS.granted) {
      //     pools.push(pool)
      //   }
      // })

      const poolsIds = pools.map((device) => device.item_id);

      tabs.push({
        title: 'Pool',
        content: await new CapacityTableBuilder("global-pools", "pool", this.request)
          .setItemLabel("Pool")
          .addItems(poolsIds)
          .addDefaultMetrics()
          .useDedupe()
          .addGrowth()
          .addPrediction(false)
          .addUsed()
          .addTotal()
          .addUrl()
          .generateContentWithPredictions(),
      });

      // pool logical capacity (only for hw_types listed in logicalCapacityHwTypes)
      const logicalPools = pools.filter(pool => logicalCapacityHwTypes.includes(pool.hw_type) && pool.subsystem === 'pool');
      if (logicalPools.length > 0) {
        const logicalPoolHwTypes = [...new Set(logicalPools.map(pool => pool.hw_type))];

        const poolLogicalBox = await buildLogicalCapacityTable({
          id: 'global-pool-logical',
          items: logicalPools,
          metricHwTypes: logicalPoolHwTypes,
          metricSubsystem: 'pool',
          leadingColumns: [
            {
              header: { value: 'Device' },
              getCell: (pool) => {
                const device = pool.parents?.find(rel => rel._parent?.subsystem === 'device')?._parent;
                return { value: device ? device.label : ' ', url: device ? URL.generate(device.hw_type, 'capacity', device.item_id) : undefined };
              }
            },
            {
              header: { value: 'Pool' },
              getCell: (pool) => ({ value: pool.label, url: URL.generate(pool.hw_type, 'pool', pool.item_id) })
            }
          ],
          sort: { index: 0, isString: true }
        });

        tabs.push({
          title: 'Pool Logical',
          tabId: 'pool-logical',
          content: [
            {
              type: BOX_TYPE.HtmlTextBox,
              html: `Only pools from storage systems that support logical capacity are listed in this table.`
            } as HtmlTextBox,
            poolLogicalBox
          ]
        });
      }

      // capacity groups
      const storageGroups = await this.storageGroupsRepository.find({
        relations: {
          storage_group_devices: true
        },
        where: [{
          user_id: user.user_id,
          group_id: IsNull()
        }, {
          group_id: In(user.groups.map(group => group.group_id))
        }]
      });

      deviceCapacityTable.setStorageGroups(storageGroups);

      tabs.push({
        title: 'Group',
        tabId: 'storage-group-capacity',
        content: [
          await deviceCapacityTable.generateStorageGroupBox('global-storage-groups'),
          {
            type: BOX_TYPE.HtmlTextBox,
            html: `Capacity of user-defined Storage Groups.<br>Define Storage Groups in Settings -> Configuration -> Grouping -> Storage.`
          } as HtmlTextBox
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export abstract class StorSingleItemPage extends StorPage {
  subsystem: string;
  itemId: string;
  parentSubsystem: string = 'device';
  parentId: string;

  constructor(hwType: string, itemId: string) {
    super(hwType);
    this.itemId = itemId;
  }
}

export class StorItemPage extends StorSingleItemPage {
  pageType: string;

  constructor(hwType: string, pageType: string, itemId: string) {
    super(hwType, itemId);
    this.pageType = pageType;
  }

  /**
   * Renders a tab that declares subTabs as a nested tab row with one graph per
   * subTab. Used by the totals and the single path of getPage(), which differ
   * only in the items the graph defaults to and in the box parts they set.
   */
  private async getSubTabs(
    tab: { label: string; subTabs: IStorageSubTab[]; },
    tabIndex: string,
    uuids: string[],
    aggregated: boolean,
    box?: Partial<FourGraphBox>,
  ): Promise<Tab> {
    const subTabs: Tab[] = [];

    for (const [index, subTab] of tab.subTabs.entries()) {
      const childItems = subTab.childSubsystem
        ? (await this.objectItemsRepository.find({
          relations: { parents: true },
          where: {
            hw_type: this.hwType,
            subsystem: subTab.childSubsystem,
            parents: { parent: this.itemId.toString() }
          }
        })).map(i => i.item_id)
        : undefined;

      subTabs.push({
        title: subTab.label,
        // the parent tab key always prefixes the id - subTab ids are only unique
        // within their own tab. Without an explicit id the position is used, and
        // only for aggregating tabs: dashboard items of the single path have no
        // tabId stored and are matched by label instead
        tabId: subTab.tabId
          ? `storage-${tabIndex}-${subTab.tabId}`
          : (aggregated ? `storage-${tabIndex}-${index}` : undefined),
        content: [{
          ...box,
          type: BOX_TYPE.FourGraphBox,
          metrics: subTab.metrics,
          peakMetric: checkPeakMetric(this.hwType, this.subsystem, subTab.metrics),
          uuids: childItems ? childItems : uuids,
          aggregated: childItems ? true : aggregated,
        } as FourGraphBox],
      });
    }

    return {
      title: tab.label,
      tabId: `storage-${tabIndex}`,
      content: [],
      subTabs: subTabs,
    };
  }

  async getPage() {

    if (this.pageType.split('-')[2]) {
      this.subsystem = this.pageType.replace('-' + this.pageType.split('-')[2], '');
      this.pageType = this.pageType.split('-')[2];
    } else {
      this.subsystem = this.pageType === 'cpu-core' ? 'cpu-core' : this.pageType.split('-')[0];
      this.pageType = this.pageType === 'cpu-core' ? null : this.pageType.split('-')[1];
    }

    let stor_items = [];
    let tabs: Tab[] = [];
    let title: string;

    if (this.pageType) {

      // totals
      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        }, where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          parents: {
            parent: this.itemId.toString()
          }
        }
      });
      stor_items = items.map(i => i.item_id);

      title = this.subsystem + ' totals';

      for (const tabIndex in Storage.technology[this.hwType]['subsystems'][this.subsystem]['totals'][
        this.pageType
      ]['tabs']) {
        const subsys = Storage.technology[this.hwType]['subsystems'][this.subsystem];
        const tab = subsys['totals'][this.pageType]['tabs'][tabIndex];
        if (!tab) {
          console.warn("No tab definition for " + this.hwType + " " + this.subsystem + " " + this.pageType + " " + tabIndex + " found");
          continue;
        }

        const aggregated = subsys['totals'][this.pageType]['single'] ? false : true;

        let parentType = MetricsWrapper.getParent(ClassKey.STORAGE, this.hwType, this.subsystem);

        if (tab.subTabs) {
          tabs.push(await this.getSubTabs(tab, tabIndex, aggregated ? stor_items : [this.itemId.toString()], aggregated, {
            label: subsys['label'] ? subsys['label'] : this.subsystem,
            parent: parentType ? {
              label: parentType.label,
              subsystem: parentType.subsystem
            } : undefined,
          }));
          continue;
        }

        // regroup
        let regroupBox: RegroupButtonBox = {
          type: BOX_TYPE.RegroupButtonBox,
          graphs: []
        };

        const regroupCategoryMetrics = checkRegroupMetric(tab.metrics ?? []);

        if (regroupCategoryMetrics !== null) {

          const availableMetrics = (await MetricsWrapper.getMetrics(this.hwType, this.subsystem)).map(metric => metric.metric);

          const regroupMetrics = regroupCategoryMetrics.filter(categoryMetric =>
            availableMetrics.includes(categoryMetric) === true
          );

          if (regroupMetrics.find(metric => metric.includes("write")) !== undefined && regroupMetrics.find(metric => metric.includes("read")) !== undefined) {
            // total with read/write aggregated
            for (const totalMetric in storageRegroupTotalMetric) {
              if (!availableMetrics.includes(storageRegroupTotalMetric[totalMetric][0])) {
                continue;
              }
              const graphLabel = `${subsys['label'] ? subsys['label'] : this.subsystem} ${totalMetric}`;

              regroupBox.graphs.push({
                uuids: aggregated ? stor_items : [this.itemId.toString()],
                aggregated: aggregated,
                label: subsys['label'] ? subsys['label'] : this.subsystem,
                graphLabel: graphLabel,
                parent: parentType ? {
                  label: parentType.label,
                  subsystem: parentType.subsystem
                } : undefined,
                url: URL.generate(this.hwType, this.subsystem + "-" + getRegroupMetricPage(storageRegroupTotalMetric[totalMetric][0]), this.itemId),
                tab: totalMetric === 'Latency' || totalMetric === 'Block Size' ? 'Average' : 'Total',
                metrics: storageRegroupTotalMetric[totalMetric][1] !== undefined
                  ? [
                    {
                      ...Storage.metrics[storageRegroupTotalMetric[totalMetric][0]],
                      aggregate: METRIC_AGGREGATE.sum,
                      type: CHART_TYPE.line,
                      stacked: false,
                      order: 0,
                    },
                    {
                      ...Storage.metrics[storageRegroupTotalMetric[totalMetric][1]],
                      aggregate: METRIC_AGGREGATE.sum,
                      type: CHART_TYPE.line,
                      stacked: false,
                      order: 1,
                    }
                  ]
                  : [
                    {
                      ...Storage.metrics[storageRegroupTotalMetric[totalMetric][0]],
                      type: CHART_TYPE.line,
                      stacked: false,
                      order: 0,
                    }
                  ]
              });
            }

          } else {
            // per metric tab
            for (const regroupMetric of regroupMetrics) {
              if (!Storage.metrics[regroupMetric]) {
                continue;
              }

              const graphLabel = `${subsys['label'] ? subsys['label'] : this.subsystem} ${Storage.metrics[regroupMetric]['label'] ? Storage.metrics[regroupMetric]['label'] : regroupMetric}`;

              regroupBox.graphs.push({
                uuids: aggregated ? stor_items : [this.itemId.toString()],
                aggregated: aggregated,
                label: subsys['label'] ? subsys['label'] : this.subsystem,
                graphLabel: graphLabel,
                parent: parentType ? {
                  label: parentType.label,
                  subsystem: parentType.subsystem
                } : undefined,
                url: URL.generate(this.hwType, this.subsystem + "-" + getRegroupMetricPage(regroupMetric), this.itemId),
                tab: getRegroupMetricTab(regroupMetric),
                metrics: [
                  {
                    ...Storage.metrics[regroupMetric],
                    type: regroupMetric.includes("resp_t") || regroupMetric.includes("block_size")
                      ? CHART_TYPE.line
                      : CHART_TYPE.area,
                    stacked: regroupMetric.includes("resp_t") || regroupMetric.includes("block_size")
                      ? false
                      : true,
                    order: 0,
                  }
                ]
              });
            }
          }
        }

        const newTab: Tab<FourGraphBox | RegroupButtonBox> = {
          title: tab.label,
          tabId: `storage-${tabIndex}`,
          content: []
        };

        if (regroupBox.graphs.length >= 1) {
          newTab.content.push(regroupBox);
        }

        if (tab.metrics.find(m => m.aggregate === METRIC_AGGREGATE.sum)) {
          parentType = undefined;
        }

        newTab.content.push({
          type: BOX_TYPE.FourGraphBox,
          metrics: tab.metrics ?? [],
          uuids: aggregated ? stor_items : [this.itemId.toString()],
          aggregated: aggregated,
          label: subsys['label'] ? subsys['label'] : this.subsystem,
          //label: this.subsystem,
          parent: parentType ? {
            label: parentType.label,
            subsystem: parentType.subsystem
          } : undefined,
          skipNull: tab.skipNull ?? undefined,
          sort: tab.sort ?? undefined,
        } as FourGraphBox);

        tabs.push(newTab);
      }
    } else {
      // single

      if (Storage.technology[this.hwType]['subsystems'][this.subsystem]['single']) {

        let item = await this.objectItemsRepository.findOneBy({
          hw_type: this.hwType,
          subsystem: this.subsystem,
          item_id: this.itemId,
        });

        for (const tabIndex in Storage.technology[this.hwType]['subsystems'][this.subsystem]['single']) {
          const tab = Storage.technology[this.hwType]['subsystems'][this.subsystem]['single'][tabIndex];
          if (!tab) {
            console.warn("No tab definition for " + this.hwType + " " + this.subsystem + " " + this.pageType + " " + tabIndex + " found");
            continue;
          }

          if (tab.subTabs) {
            tabs.push(await this.getSubTabs(tab, tabIndex, [item.item_id], false));
            continue;
          }

          // Uses getParentPerItem to find root device from transitive ItemRelation ancestors in one query.
          if (tab.customTableSubsystem) {
            const [item] = await this.objectItemsRepository.find({
              where: { item_id: In([this.itemId]) },
              relations: { parents: { _parent: true } },
            });
            const storageItemId = getParentPerItem(item ? [item] : [])[this.itemId]?.item_id;
            if (storageItemId) {
              const box = await buildChildCustomTableBox(this.hwType, tab.customTableSubsystem, this.itemId, storageItemId, this.objectItemsRepository);
              if (box) tabs.push({ title: tab.label, tabId: `storage-${tabIndex}`, content: [box] });
            }
            continue;
          }

          // Uses getParentPerItem for root device; finds direct parent by subsystem match for the row to display.
          if (tab.customTableParentSubsystem) {
            const [item] = await this.objectItemsRepository.find({
              where: { item_id: In([this.itemId]) },
              relations: { parents: { _parent: true } },
            });
            const storageItemId = getParentPerItem(item ? [item] : [])[this.itemId]?.item_id;
            const parentItemId = item?.parents?.find(r => r._parent?.subsystem === tab.customTableParentSubsystem)?._parent?.item_id;
            if (storageItemId && parentItemId) {
              const box = await buildParentCustomTableBox(this.hwType, tab.customTableParentSubsystem, parentItemId, storageItemId);
              if (box) tabs.push({ title: tab.label, tabId: `storage-${tabIndex}`, content: [box] });
            }
            continue;
          }

          let childItems: string[];
          if (tab.childSubsystem) {
            childItems = (await this.objectItemsRepository.find({
              relations: {
                parents: true
              },
              where: {
                hw_type: this.hwType,
                subsystem: tab.childSubsystem,
                parents: {
                  parent: this.itemId.toString()
                }
              }
            })).map(i => i.item_id);
          }

          // second y-axis
          let availableMetrics = undefined;
          //if (tab.metrics.find(metric => ['data_rate', 'io_rate'].includes(metric.metric))) {
          //  availableMetrics = [Storage.tabs.single.resp_t.total.metrics[0]]; <-- bug
          //}


          let content: (FourGraphBox | PredictionGraphBox | TextBox | HtmlTextBox)[] = [{
            type: BOX_TYPE.FourGraphBox,
            metrics: tab.metrics,
            peakMetric: checkPeakMetric(this.hwType, this.subsystem, tab.metrics),
            //availableMetrics: availableMetrics,
            uuids: childItems ? childItems : [item.item_id],
            aggregated: childItems ? true : false,
            skipNull: tab.skipNull ?? undefined,
            sort: tab.sort ?? undefined,
          } as FourGraphBox];

          const capacityMetric = tab.metrics.find(metric => metric.metric === 'capacity_used');
          if (this.subsystem === 'pool' && capacityMetric) {

            const metricsWrapper = await (new MetricsWrapper(['capacity_total'], [this.itemId])).getLastDailyValuesFromTable();
            const capacityTotal = metricsWrapper[this.itemId] && metricsWrapper[this.itemId]['capacity_total'] !== undefined
              ? metricsWrapper[this.itemId]['capacity_total']
              : undefined;

            content.push(await Prediction.generatePredictionBox({
              item_id: this.itemId,
              metric: {
                ...capacityMetric,
                order: 0,
                type: CHART_TYPE.line,
                stacked: false,
              },
              other_metrics: [],
              frequency: '1d',
              command: 'predict_capacity',
              interval: 'year',
              max: capacityTotal
            }));
          }

          tabs.push({
            title: tab.label,
            tabId: `storage-${tabIndex}`,
            content: content,
          });
        }

        if (Topology.hasTopology(ClassKey.STORAGE, this.hwType, this.subsystem)) {
          tabs.push(
            await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
          );
        }
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class StorPortTypePage extends StorPage {
  title: string = 'Port IO';
  itemId: string;
  metricType: string;

  constructor(itemId: string, metricType: string, hwType: string) {
    super(hwType);
    this.itemId = itemId;
    this.metricType = metricType;
  }

  async getPage() {

    if (!['io', 'data'].includes(this.metricType)) {
      return [];
    }

    const unit = this.metricType === 'io' ? UNIT.IOPS : UNIT.bytes_per_second;
    const _shortcut = this.metricType === 'io' ? SHORTCUT.IOPS : SHORTCUT.bytes_per_second;
    const defaultPrefix = this.metricType === 'io' ? undefined : UNIT_PREFIX.mega;

    let title = 'Port ' + this.metricType.toUpperCase();

    let tabs: Tab[] = [];
    if (this.itemId) {

      const itemIds = (await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          hw_type: this.hwType,
          subsystem: 'port'
        }
      })).map(item => item.item_id);

      tabs.push({
        title: 'Total',
        tabId: `total-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType + "_rate",
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " rate",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: itemIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Read',
        tabId: `read-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType === "data" ? "read" : "read_" + this.metricType,
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " read",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: itemIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Write',
        tabId: `write-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType === "data" ? "write" : "write_" + this.metricType,
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " write",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: itemIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });

      const portTypesIds = (await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          hw_type: this.hwType,
          subsystem: 'port_type'
        }
      })).map(item => item.item_id);

      tabs.push({
        title: 'Total Per Type',
        tabId: `total-type-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType + "_rate",
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " rate",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: portTypesIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Read Per Type',
        tabId: `read-type-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType === "data" ? "read" : "read_" + this.metricType,
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " read",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: portTypesIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Write Per Type',
        tabId: `write-type-${this.metricType}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              {
                metric: this.metricType === "data" ? "write" : "write_" + this.metricType,
                unit: unit,
                shortcut: _shortcut,
                label: this.metricType.toUpperCase() + " write",
                type: CHART_TYPE.line,
                stacked: false,
                defaultPrefix: defaultPrefix
              }
            ],
            uuids: portTypesIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

}
