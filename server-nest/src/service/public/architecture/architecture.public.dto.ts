import type { Property } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';

export class PublicItemsContainerDTO {
  /** Container label; give it or item_id. */
  label?: string;
  item_id?: string;
  hw_type?: string;
  subsystem?: string;
}

export class PublicItemsSubjectDTO {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  names?: string[];
  container?: PublicItemsContainerDTO;
  /** true: the device-level objects of every class (the roots NG's screens list), not only the unparented ones */
  devices?: boolean;
}

export class PublicItemsRequestDTO {
  subject: PublicItemsSubjectDTO;
  conditions?: { axis?: string; key: string; op: string; value: string | number; unit?: string }[];
  count?: boolean;
  page?: number;
  limit?: number;
}

/** Display names + UI page every public object row adds next to its keys; never Item's menu URL fields. */
export class PublicObjectDisplayDTO {
  class_label?: string | null;
  hw_type_label?: string | null;
  subsystem_label?: string | null;
  /** Root-relative UI page path; null when the kind has none. Never a menu URL (/api/menu/…). */
  ui_path?: string | null;
}

export class PublicObjectRowDTO extends PublicObjectDisplayDTO {
  item_id: string;
  label: string;
  class?: string | null;
  hw_type: string;
  subsystem: string;
}

/** Root parent of a row (device, vCenter, cluster) with labels and UI page; unknown keys are null. */
export class PublicRootParentDTO extends PublicObjectDisplayDTO {
  item_id: string | null;
  label: string | null;
  class?: string | null;
  hw_type: string | null;
  subsystem: string | null;
}

export class PublicItemRowDTO extends PublicObjectDisplayDTO {
  item_id: string;
  label: string;
  class?: string | null;
  hw_type: string;
  subsystem: string;
  /** null when the item has no root parent. */
  root_parent: PublicRootParentDTO | null;
}

export class PublicItemsContainerEchoDTO extends PublicObjectDisplayDTO {
  item_id: string;
  label: string;
  class?: string | null;
  hw_type: string;
  subsystem: string;
}

export class PublicItemsDataDTO {
  count: number;
  page?: number;
  limit?: number;
  items?: PublicItemRowDTO[];
  container?: PublicItemsContainerEchoDTO;
  items_dropped?: { not_in_container: number };
}

export class PublicItemsResponseDTO extends BasicResponseDTO {
  data: PublicItemsDataDTO;
}

export class PublicRelationRowDTO extends PublicObjectDisplayDTO {
  item_id: string;
  label: string;
  class?: string | null;
  hw_type: string;
  subsystem: string;
  depth: number;
  is_root?: boolean;
}

export class PublicRelationsDataDTO {
  item: PublicObjectRowDTO;
  direction: string;
  depth_max?: number;
  items: PublicRelationRowDTO[];
  items_dropped: number;
}

export class PublicRelationsResponseDTO extends BasicResponseDTO {
  data: PublicRelationsDataDTO;
}

/** One metric of a kind; first four fields are always returned, the rest reflect NG's definition (null = unstated). */
export class PublicMetricDTO {
  metric: string;
  label: string;
  shortcut: string;
  unit: string;
  long_label?: string | null;
  description?: string | null;
  value_type?: 'number' | 'text' | null;
  unit_state?: 'stated' | 'none' | 'absent' | 'unrecognized' | 'needs_evidence';
  unit_note?: string | null;
  unit_said?: string | null;
  precision?: number | null;
  derived_from?: { metric: string; aggregation: 'max_of_averages' } | null;
  rollup?: 'avg' | 'max' | 'sum' | null;
  family?: string | null;
  /** The kind's default measure per the family table (defaultSuperlativeMetric/busiestMetric); false otherwise. */
  grain_default?: boolean;
  /** Its family's usual metric on this kind per the family table, from any source (e.g. bits vs bytes of one traffic). */
  family_default?: boolean;
  /** Roles in NG's capacity table, from subsystem key mappings (not label/family inference). */
  capacity_roles?: Array<'total' | 'used' | 'free'>;
}

export class PublicMetricsResponseDTO extends BasicResponseDTO {
  data: PublicMetricDTO[];
}

/** A stored column NG deliberately withholds as a metric, with the reason and (if given) a name/description. */
export class PublicWithheldMetricDTO {
  metric: string;
  reason: string;
  label?: string | null;
  said?: string | null;
}

export class PublicWithheldMetricsResponseDTO extends BasicResponseDTO {
  data: PublicWithheldMetricDTO[];
}

export class PublicMetadataVersionDTO {
  /** Opaque fingerprint of NG's definitions; equal revisions mean equal definitions — compare, never parse. */
  definitions_revision: string;
}

export class PublicMetadataVersionResponseDTO extends BasicResponseDTO {
  data: PublicMetadataVersionDTO;
}

export class PublicPageChartMetricDTO {
  metric: string;
  /** The kind the metric is read from: the kind itself, or a child kind the page draws. */
  subsystem: string;
}

/** One child an object's page counts in a chart drawn from its children. */
export class PublicPageChartMemberDTO {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
}

/** A chart, tab or table title on a kind's pages, with the metrics it draws. */
export class PublicPageChartDTO {
  /** The title as the page shows it. */
  title: string;
  /** The tab or page the title sits in, when it is a sub-tab or a totals tab. */
  within: string | null;
  place: 'overview' | 'tab' | 'table' | 'totals';
  metrics: PublicPageChartMetricDTO[];
  /** True when the page draws the object's children, not the object itself. */
  children: boolean;
  /** True when the page draws the children's total, false when it draws each one, null when the page decides. */
  total: boolean | null;
  /** Asked with item_id, on a row drawn from children: the children that object's page draws it from, null when the page does not draw it. */
  members?: PublicPageChartMemberDTO[] | null;
}

export class PublicPageChartsResponseDTO extends BasicResponseDTO {
  data: PublicPageChartDTO[];
}

export class PublicAllowedValueDTO {
  value: string;
  meaning: string;
}

/** Property of a kind; typed=true adds type, unit and allowed values. */
export interface PublicPropertyDTO extends Property {
  type?: 'number' | 'string' | 'item' | 'item_id' | 'timestamp' | null;
  /** Allowed values (typed only); null when open. */
  allowed_values?: PublicAllowedValueDTO[] | null;
}
