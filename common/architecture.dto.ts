import { BasicResponseDTO } from './basicResponse.dto';
import { ItemGroup, ParentRegex, ParentTag } from './customGroup.dto';
import { IMetricType, IWithUnit } from './pageResponse.dto';
import { CustomLinksSearchResult } from './customLinks.dto';

export class DeleteArchitecture {
  hostcfg_id: string;
}

export class Architecture {
  item_id: string;
  label: string;
  object_id: string;
  hw_type: string;
  subsystem: string;
  parents?: string[];
  children?: string[];
  agent_mapping?: string;
  hostcfg_id?: string;
  wwn?: string;
  wwns?: string[];
  target_wwn: string;
  target_wwns: string[];
  agent_type?: string;
  interfaces?: ArchItemInterface[];
  mapping_value?: string;
}

export interface ArchItemInterface {
  item_id: string;
  interface_name: string;
  interface_item_id?: string;
  mac: string;
  ips: string[];
}

export interface IHwTypeBase {
  class?: string;
  hw_type: string;
  label: string;
  active?: boolean;
  allowed?: boolean;
}

export class Subsystem {
  subsystem: string;
  label: string;
  hw_type?: string;
  class?: string;
  items?: Item[];
}

export class ClassSubsystemResponseDto {
  class: string;
  classLabel: string;
  subsystem: string;
  subsystemLabel: string;
}

export class HwTypeSubsystemResponseDto {
  hwType: string;
  hwTypeLabel: string;
  subsystem: string;
  subsystemLabel: string;
}

export class ClassificationResponseDto extends BasicResponseDTO {
  data: (ClassSubsystemResponseDto | HwTypeSubsystemResponseDto)[];
}

export class Class {
  label: string;
  class: string;
  active?: boolean;
}

export class ItemIds {
  item_ids: string[];
}

export class Labels {
  [key: string]: string;
}

export class Item {
  item_id: string;
  label: string;
  hw_type?: string;
  _hw_type?: {
    label: string;
  };
  subsystem?: string;
  _subsystem?: {
    label: string;
  };
  class?: string;
  _class?: {
    label: string;
  };
  /** Direct parents visible to the caller, sorted by label. */
  parents?: Item[];
  root_parent?: Item;
  url?: string;
  root_parent_url?: string;

  hostcfg_id?: string;
  tags_labels?: string[];
  is_dynamic?: boolean;
  ip_addresses?: string[];
  /** Addresses that matched the search (only with ip_op). */
  matched_ips?: string[];
  mac_addresses?: string[];
  lun_id?: string[];
  wwn?: string[];
  host_wwns?: string[];
  properties?: ItemProperties;
  health_status?: string;
  custom_links?: CustomLinksSearchResult[];
  agent?: {
    last_data?: string;
    version?: string;
  };

  deleted?: boolean;

  // deprecated
  subsystem_detail?: Subsystem;
}

export class ItemProperties {
  ip_addresses?: string[];
  mac_addresses?: string[];
  lun_id?: string[];
  wwn?: string[];
  host_wwns?: string[];
  health_status?: string;
  power_state?: string;
}

export class OverlimitItem extends Item {
  overlimit: string;
}

export class RegexPreviewDTO {
  class?: string;
  hw_type?: string;
  device?: string;
  regex?: string | string[];
  subsystem: string;
  tags?: string[];
  parents?: {
    intersection: boolean;
    tags?: ParentTag[];
    item_ids?: string[];
    regex?: ParentRegex[];
  };
  linuxExclude?: boolean;
}

export class ItemGroupPreview extends ItemGroup {
  class?: string;
  hw_type?: string;
  subsystem: string;
  linuxExclude?: boolean; // !ACL = keep or delete?
}

export interface SearchResult {
  metadata: {
    start: number;
    end: number;
    max: number;
    page: number;
    info?: string;
    /** Exact IP-search metadata; absent for legacy searches. */
    total?: number;
    limit?: number;
    ip_filter?: { version: number; op: string; value?: string; from?: string; to?: string; cidr?: string };
    /** The name operation the search applied; absent when the request gave no name_op (the legacy "contains"). */
    name_filter?: { version: number; op: PublicNameOp; value: string };
  };
  items: Item[];
}

// Interfaces from backend class def

export interface IMetric extends IMetricType {
  metric: string;
  label: string;
  wrappedLabel?: string;
  longLabel?: string;
  defaultPrecision?: number;
  metricType?: string;
  minInterval?: number;
  customGroupLabel?: string;
}

export interface IDefaultSubsystem {
  label?: string;
  excluded?: {
    all?: string[],
    alerting?: string[],
    customGroup?: string[],
    reporter?: string[],
    exporter?: string[];
  };
  metrics?: Record<string, IMetric>;
}

export interface IStatusDefinition {
  explicit?: string,
  calculated?: string[];
}

export interface ITechnology extends Record<string, {
  order?: number;
  label?: string;
  subsystems?: Record<string, IDefaultSubsystem>;
  status?: IStatusDefinition;
}> { }

export interface IClass {
  class: string;
  hwTypes: ITechnology;
}

export interface Property extends Partial<IWithUnit> {
  property_name: string;
  label: string;
  isMandatory?: boolean;
}

export interface CustomTableDefinition {
  table: string;
  label: string;
}
// End interfaces from backend class def

export class ItemGroupMetricRequest extends ItemGroup {
  class?: string;
  hw_type?: string;
  subsystem: string;
}

export class GroupedMetrics {
  [key: string]: IMetric[];
}


export class ItemGroupConfigurationRequest extends ItemGroupMetricRequest { }
export class CustomTablesConfigurationRequest extends ItemGroupMetricRequest { }

export class LabelsResponseDTO extends BasicResponseDTO {
  data: Labels;
}

export class PropsResponseDTO extends BasicResponseDTO {
  data: Property[];
}

export class CustomTableResponseDTO extends BasicResponseDTO {
  data: CustomTableDefinition[];
}

export class ItemsResponseDTO extends BasicResponseDTO {
  data: Item[];
}

export class ItemAliasesResponseDTO extends BasicResponseDTO {
  data: (Item & { alias: string; })[];
}

export class ItemsSearchResponseDTO extends BasicResponseDTO {
  data: SearchResult;
}

export class HwTypesResponseDTO extends BasicResponseDTO {
  data: IHwTypeBase[];
}

export class SubsystemsResponseDTO extends BasicResponseDTO {
  data: Subsystem[];
}

export class ClassesResponseDTO extends BasicResponseDTO {
  data: Class[];
}

export class MetricsResponseDTO extends BasicResponseDTO {
  data: IMetric[];
}
export class GroupedMetricsResponseDTO extends BasicResponseDTO {
  data: GroupedMetrics;
}

export class ArchitectureResponseDTO extends BasicResponseDTO {
  data: IClass[];
}

export class VendorKeysResponseDTO extends BasicResponseDTO {
  data: string[];
}

export class HwTypeKeysResponseDTO extends BasicResponseDTO {
  data: string[];
}

// name_op matching is case-insensitive; without it, search stays the legacy "contains" with wildcards
export const PUBLIC_NAME_OPS = ['eq', 'prefix', 'suffix', 'contains'] as const;
export type PublicNameOp = typeof PUBLIC_NAME_OPS[number];
