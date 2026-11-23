import type { ExporterValuesEnum } from '@const/exporter.constants';
import {
  MetricFilter,
  Operator,
  PublicExportCapacityRequestDTO,
  PublicExportConfigurationRequestDTO,
  PublicExportTimeseriesAggregateRequestDTO,
} from '@dto/exporter.dto';
import { PublicObjectRowDTO, PublicRootParentDTO } from '../architecture/architecture.public.dto';

/** Statistic of an object's values over the window. */
export type FilterStatistic = NonNullable<MetricFilter['statistic']>;

export class PublicAggregateScopeDTO {
  class?: string;
  kind: string;
  platforms?: 'all' | string[];
  /** The container by its label or its item_id. */
  container?: { label?: string; item_id?: string };
  names?: string[];
  /** Exact item set, intersected with the other scope filters. */
  item_ids?: string[];
  tags?: string[];
}

export class PublicAggregateOrderingDTO {
  /** Metric to rank by; the item's other metric rows stay. */
  by?: string;
  direction: 'asc' | 'desc';
  limit: number;
}

export class PublicAggregateWindowRequestDTO {
  preset?: 'this_week' | 'previous_week' | 'this_month' | 'previous_month' | 'today' | 'yesterday';
  last_days?: number;
  previous_days?: number;
  /** Epoch seconds. */
  start?: number;
  end?: number;
}

/** Body of POST exporter/timeseries/aggregate (uuids or scope). */
export class PublicAggregateRequestDTO extends PublicExportTimeseriesAggregateRequestDTO {
  scope?: PublicAggregateScopeDTO;
  metric_family?: string;
  unit?: string;
  output_unit?: string;
  ordering?: PublicAggregateOrderingDTO;
  /** Per-metric aggregation; defaults to values. */
  metric_values?: Record<string, ExporterValuesEnum>;
  set_aggregate?: 'sum' | 'avg' | 'max' | 'min';
  windows?: PublicAggregateWindowRequestDTO[];
  tz?: string;
}

export class PublicPropertySubjectDTO {
  class?: string;
  hw_type?: string;
  subsystem?: string;
}

export class PublicPropertyConditionDTO {
  axis?: 'property';
  key: string;
  op: 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'contains';
  value: string | number;
  unit?: string;
}

/** Body of POST exporter/configuration (uuids, names or subject). */
export class PublicConfigurationRequestDTO extends PublicExportConfigurationRequestDTO {
  names?: string[];
  subject?: PublicPropertySubjectDTO;
  conditions?: PublicPropertyConditionDTO[];
  typed?: boolean;
  /** true: only keys the UI shows; false: all stored keys. */
  uiVisible?: boolean;
  /** Same switch as uiVisible. Omitted or `all` = everything. */
  view?: 'ui' | 'all';
}

/** Body of POST exporter/capacity (uuids, subsystem, names or subject). */
export class PublicCapacityRequestDTO extends PublicExportCapacityRequestDTO {
  names?: string[];
  subject?: PublicPropertySubjectDTO;
  /** Wrap rows in { analyzer_active, items }. */
  include_analyzer_state?: boolean;
}

export class PublicAggregateCoverageDTO {
  platform: string;
  key: string | null;
  reason?: 'no_family' | 'ambiguous' | 'unit' | 'no_metric';
  keys?: string[];
  /** With `no_metric`: the metric keys this platform defines for this kind, so the caller can ask again without guessing. */
  available?: string[];
  message?: string;
  items_count: number;
}

export class PublicAggregateWindowDTO {
  label: string;
  /** Epoch seconds, inclusive. */
  start: number;
  /** Epoch seconds, exclusive. */
  end: number;
}

export class PublicAggregateDeltaDTO {
  absolute: number;
  /** null when the first window is 0. */
  percent: number | null;
}

export class PublicNumberDisplayDTO {
  value: number;
  unit: string;
}

export class PublicAggregateRowDTO {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  /** Root parent with labels and page; null when none or not visible. */
  root_parent: PublicRootParentDTO | null;
  metric_family?: string;
  contributed_key: string;
  /** Dictionary label of the measure ("CPU"); omitted when the dictionary is silent. Item name stays in `label`. */
  metric_label?: string;
  unit: string | null;
  unit_shortcut: string | null;
  value?: number | null;
  values?: (number | null)[];
  /** Graph print of `value` when the dictionary can format it. `value` stays in the base for filters. */
  display?: PublicNumberDisplayDTO;
  displays?: (PublicNumberDisplayDTO | null)[];
  delta?: PublicAggregateDeltaDTO | null;
  /** Root-relative UI page of the object, as every public object row sends it; null when NG has no page for it. */
  ui_path?: string | null;
}

export class PublicAggregateAggregationDTO {
  per_item: string;
  set: 'sum' | 'avg' | 'max' | 'min' | null;
}

export class PublicAggregateDroppedDTO {
  acl: number;
  no_data: number;
}

export class PublicAggregateSetDTO {
  label: string;
  value?: number | null;
  values?: (number | null)[];
  delta?: PublicAggregateDeltaDTO | null;
  metric_label?: string;
  display?: PublicNumberDisplayDTO;
  displays?: (PublicNumberDisplayDTO | null)[];
  unit: string | null;
  unit_shortcut: string | null;
  items_count: number;
  items_dropped: PublicAggregateDroppedDTO;
}

/** How a filter by `statistic` judged the addressed objects. */
export class PublicAggregateFilterDTO {
  statistic: FilterStatistic;
  operator: Operator;
  value: number;
  unit?: string;
  /** Addressed objects (after ACL) with a value of `statistic` in the window. */
  evaluated: number;
  /** Of them, the ones that met the threshold, before ordering and limit. */
  passed: number;
  /** Addressed objects with no value in the window: they neither passed nor failed. */
  no_data: number;
  /** Null when no platform was read. */
  resolution_minutes: number | null;
}

export class PublicAggregateMetadataDTO {
  total: number;
  returned: number;
  interval: number;
  metric_family?: string;
  unit?: string;
  output_unit?: string;
  metric?: string[];
  coverage: PublicAggregateCoverageDTO[];
  windows?: PublicAggregateWindowDTO[];
  aggregation?: PublicAggregateAggregationDTO;
  /** Present when the request filtered by `metricFilter.statistic`. */
  filter?: PublicAggregateFilterDTO;
}

export class PublicAggregateResponseDTO {
  metadata: PublicAggregateMetadataDTO;
  items: PublicAggregateRowDTO[];
  set?: PublicAggregateSetDTO | null;
}

export class PublicTypedPropertyDisplayDTO {
  value: number;
  unit: string;
}

export class PublicTypedPropertyValueDTO {
  raw: string;
  value: number | string | null;
  unit: string | null;
  type: 'number' | 'string' | 'item' | 'item_id' | 'timestamp';
  label: string;
  display?: PublicTypedPropertyDisplayDTO;
}

export class PublicConfigurationRowDTO {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  /** Root parent with labels and page; null when none or not visible. */
  root_parent: PublicRootParentDTO | null;
  configuration: { [key: string]: PublicTypedPropertyValueDTO };
  /** Root-relative UI page of the object, as every public object row sends it; null when NG has no page for it. */
  ui_path?: string | null;
}

/** One object named by a row of a topology export, with its keys, display names and UI page. */
export class PublicTopologyNodeDTO extends PublicObjectRowDTO { }

/** A topology export asked for with nodes: the rows as before, and the objects their ID columns name. */
export class PublicTopologyWithNodesDTO {
  rows: Record<string, unknown>[];
  /** By item_id; only objects the caller may see. An id a row names that is missing here is not described. */
  nodes: Record<string, PublicTopologyNodeDTO>;
}
