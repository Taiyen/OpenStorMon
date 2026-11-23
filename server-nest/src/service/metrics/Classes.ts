import { ChartType, MetricAggregate, IMetricType, UnitPrefix, GraphBaseParent } from '@dto/pageResponse.dto';
import { Unit } from '@dto/subsystemMetricsResponse.dto';
import { IMetrics, ITabsDefinitions } from './class/Storage';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MetricGranularity } from '@const/metricGranularity.constants';
import { MenuItem } from "@dto/menuResponse.dto";

export * from './class/Cloud';
export * from './class/Container';
export * from './class/Database';
export * from './class/San';
export * from './class/Lan';
export * from './class/Storage';
export * from './class/Virtualization';
export * from './class/Backup';
export * from './class/ServerSP';
export * from './class/Tape';

export interface IStatusDefinition {
  explicit?: string,
  calculated?: string[];
}

export interface ITopologyDefinition {
  isRootLevel?: boolean;
  hasTopologyChildren?: boolean;
  menuItem?: MenuItem;
  topologies?: ITopology;
}

export interface IClassDefinition {
  label: string;
  order: number;
  technology: ITechnology<IDefaultSubsystem>;
  metrics?: IMetrics;
  tabs?: ITabsDefinitions;
  topology?: ITopologyDefinition;
  /**
   * Default metric granularity applied to every technology in this class
   * unless the technology defines its own `granularity` override.
   * Omit for ONE_MINUTE default.
   */
  defaultGranularity?: MetricGranularity;
}

export interface Advisor {
  metrics?: string[]; // list of metrics to check
  summedMetrics?: { [metrics_name: string]: string[]; }; // list of metrics to sum up
}

export interface ICmdbConfiguration {
  parentSubsystem?: string[];
  cmdbLabel?: string;
}


export interface IClassCMDBConfiguration {
  subsystems?: {
    [subsystem: string]: ICmdbConfiguration & { autoConfiguration?: string[]; };
  };
  excludedSubsystems?: string[];
  parentSubsystem?: string[];
}

export interface IHwTypeCMDBConfiguration extends IClassCMDBConfiguration { };

export interface ToolExclude {
  all?: boolean;
  alerting?: boolean;
  reporter?: boolean | {
    healthStatus?: boolean;
    configuration?: boolean;
    performance?: boolean;
  };
  exporter?: boolean | {
    configuration?: boolean;
    performance?: boolean;
  };
  customGroup?: boolean;
  tags?: boolean;
}

export interface ITopology {
  [topologyType: string]: string | ITopologyDetail;
}

export interface ITopologyDetail {
  label: string;
  subsystems?: string[];
  // hw_types this topology never applies to (e.g. SAN-switch topology is meaningless
  // for Ethernet/iSCSI-only NAS like TrueNAS — their ports have no FC WWN).
  excludeHwType?: string[];
  includeHwType?: string[];
}

export interface IDefaultSubsystem {
  label?: string;
  parent?: string;
  aliases?: boolean;
  pingable?: boolean;
  customLinks?: boolean;
  healthStatus?: boolean;
  isMappable?: boolean;
  top?: { [group: string]: string[]; };
  advisor?: Advisor;
  heatmap?: HeatmapItem[];
  excludedTools?: ToolExclude; // exclude subsys from tools
  excluded?: { // exclude metrics from tools
    all?: string[],
    alerting?: string[],
    customGroup?: string[],
    exporter?: string[],
    reporter?: string[],
    global_table?: string[];
  };
  configuration?: IConfiguration;
  autoConfiguration?: string[];
  cmdbConf?: ICmdbConfiguration;
  customTables?: ICustomConfigurationTable;
  eventTables?: EventTable[];
  metrics?: {
    [metric: string]: IMetric;
  };
  status?: IStatusDefinition;
  overview?: IOverviewDefinition;
  views?: {
    [viewName: string]: IViewDefinition;
  },
  topologies?: ITopology;
  cleanup?: number; // in seconds
  template?: DashboardTemplate;
  // facts about the kind's metrics that don't fit the metric definitions; passed through to the public API
  metadata?: ISubsystemMetadata;
}

export interface ISubsystemMetadata {
  /** Stored columns deliberately not exposed as metrics, with the reason for each. */
  withheld?: { [column: string]: string | IWithheldColumn };
  /** Metrics whose unit is not yet confirmed by the source. */
  unitNeedsEvidence?: { [metric: string]: string | IUnitEvidence };
}

// label/said for the API consumer, reason for whoever changes the metric definitions
export interface IWithheldColumn {
  label: string;
  said: string;
  reason: string;
}

export interface IUnitEvidence {
  said: string;
  evidence: string;
}

export interface IOverviewPerformanceTable {
  label?: string;
  subsystem: string;
  metrics: string[];
  displayShortMetricLabel?: boolean; // prefer label instead of longLabel
  hwType?: string;
}

export interface DashboardTemplate {
  label?: string; // maybe in future required
  graphs?: Graph[];
  inheritFromSummary?: boolean; // if true, graphs are loaded from summary definition
}

export interface Graph {
  label: string;
  fullMetrics?: IFullMetric[]; // from single page tab definition
  partialMetrics?: Array<{
    metric: string;
    label?: string; // legend label override (Summary only)
    type: ChartType;
    aggregate?: MetricAggregate;
    stacked?: boolean;
    order?: number;
    color?: string;
  }>;
  childSubsystem?: string | string[]; // for children graphs - single subsystem or multiple subsystems
  overrideInterval?: number; // override interval for timeseries data requests (in minutes)
  parent?: GraphBaseParent;
  skipNull?: boolean;
}

export interface IOverviewDefinition {
  variants?: {
    [key: string]: Omit<IOverviewDefinition, 'variants'>;
  },
  sections?: {
    configuration?: {
      [section: string]: {
        keys: string[]; // conf keys
        collapse?: boolean;
      };
    };
    healthStatus?: boolean;
    capacity?: boolean | {
      showTotal?: boolean;
      showUsed?: boolean;
      showFree?: boolean;
    }; // capacity_total, capacity_used, capacity_free
    environment?: string[]; // subsystems
    tags?: boolean;
  };
  sectionsOrder?: string[]; // explicit order of sections: ['healthStatus', 'configuration', 'capacity', 'environment']
  simpleGraphs?: Array<{
    metric: string;
    label: string;
  }>, // simple definition via metric & label (red line graph)
  graphs?: Array<Graph>; // full definition via Graph interface,
  performanceTable?: IOverviewPerformanceTable,
  configurationTable?: {
    label?: string;
    subsystem: string;
    properties: string[];
  };
}

export interface IViewDefinition {
  title?: string;
  keys: string[];
}

export interface IValueChecker {
  correct?: string[],
  incorrect?: string[];
}

export interface ICustomConfigurationTable {
  [tableName: string]: {
    label: string,
    properties: IConfiguration[];
  };
}

export interface EventTable {
  label: string;
  type: string;
  columns: string[];
}

//export interface ICustomConfigurationTable {
//  [tableName: string]: IConfiguration[]
//}

export interface IConfiguration {
  [key: string]: {
    label: string;
    wrappedLabel?: string;
    unit?: Unit;
    defaultPrefix?: UnitPrefix;
    decimal?: number;
    shortcut?: string;
    type?: 'number' | 'string' | 'item' | 'timestamp' | 'item_id',
    detection?: boolean;
    valueChecker?: IValueChecker;
    valueMap?: Record<number | string, string>;
    // UI/Rendering hints for menu configuration tables
    number?: boolean;
    trim?: boolean;
    colorFn?: 'percentage' | 'gripperBalance' | 'imbalance' | 'severity';
    source?: string;
    hide?: boolean;
    valueMultiplier?: number;
    metricType?: string;
    /** Allowed values when a documented source closes the set; free-text properties have none. */
    values?: IAllowedValue[];
  };
}

export interface IAllowedValue {
  value: string;
  meaning: string;
}

export interface ISubsystemConfiguration {
  label: string;
  parent?: string;
  key: string;
  config: IConfiguration;
}

export interface HeatmapItem {
  label: string;
  key: string;
  percent?: string;
  used?: string;
  total?: string;
  free?: string;
}

export type ITechnology<Subsystem> = {
  [key in HwTypeKey]?: ITechnologyHwType<Subsystem>
};

export interface IAgentHeatmapOverride {
  // For items that have an agent mapping: drop the tech's microservice-collected
  // heatmap rows so the agent's data fully replaces them. Set this when microservice
  // and agent produce different metric keys for the same concept (e.g. Proxmox
  // `memory` vs Linux `mem_util`) and both would otherwise appear as separate rows.
  // Leave false to keep microservice rows and simply add the agent's rows alongside
  // them (additive remap, no collision).
  hideMicroserviceData: boolean;
  // Allow-list of agent metric keys to surface under this tech's identity. When set,
  // only agent heatmap rows whose `metric` is in the list pass through; the rest are
  // dropped. When undefined, all of the agent's heatmap rows are kept. Microservice
  // data is unaffected by this list.
  includeOnlyAgentMetrics?: string[];
}

export interface ITechnologyHwType<Subsystem> {
  order?: number;
  label?: string;
  heatmap?: boolean;
  // Show OS agent (lpar2rrd Linux/Windows) heatmap data under this tech's identity
  // in the global dashboard heatmap, for items linked via agent_mappings.
  agentHeatmapOverride?: IAgentHeatmapOverride;
  pages?: string[];
  subsystems?: {
    [subsystem: string]: Subsystem;
  };
  status?: IStatusDefinition;
  cmdbConf?: IHwTypeCMDBConfiguration;
  topology?: ITopologyDefinition;
  /**
   * Per-technology override of the class-level `defaultGranularity`.
   * When set to FIVE_MINUTES, _1m continuous aggregate is skipped and _5m
   * is built directly from the raw hypertable.
   */
  granularity?: MetricGranularity;
}

export interface IFullMetric extends IMetric {
  type: ChartType;
  stacked: boolean;
  order?: number;
  aggregate?: MetricAggregate;
}

export type { IMetricType };

export interface IMetric extends IMetricType {
  metric: string;
  label: string;
  longLabel?: string;
  wrappedLabel?: string;
  top?: boolean;
  color?: string;
  minInterval?: number;
  metricType?: string;
  overrideInterval?: number;
  customGroupLabel?: string; // if metric should be shown in custom group with different label
  validFor?: string[]; // list of hwTypes for which this metric is valid (if not specified, valid for all hwTypes) - OS Agent specific
  description?: string; // what the value means, when the label alone does not say it
}
