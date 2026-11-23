import { BasicResponseDTO } from './basicResponse.dto';
import { CustomGroupItemGroup, ItemGroup } from './customGroup.dto';
import { ITestSection } from './microserviceResponse.dto';
import {
  OTEL_ATTRIBUTE_STYLE,
  OTEL_ENCODING,
  OTEL_GRANULARITY,
  OTEL_PERCENT_STYLE,
  OTEL_PLATFORM,
  OTEL_PROTOCOL,
} from './constants/otel.constants';

export type OtelPlatform = (typeof OTEL_PLATFORM)[keyof typeof OTEL_PLATFORM];
export type OtelEncoding = (typeof OTEL_ENCODING)[keyof typeof OTEL_ENCODING];
export type OtelGranularity = (typeof OTEL_GRANULARITY)[keyof typeof OTEL_GRANULARITY];
export type OtelPercentStyle = (typeof OTEL_PERCENT_STYLE)[keyof typeof OTEL_PERCENT_STYLE];
export type OtelAttributeStyle = (typeof OTEL_ATTRIBUTE_STYLE)[keyof typeof OTEL_ATTRIBUTE_STYLE];
export type OtelProtocol = (typeof OTEL_PROTOCOL)[keyof typeof OTEL_PROTOCOL];

export class OtelQuirks {
  protocol: OtelProtocol;
  encoding: OtelEncoding;
  maxPayloadBytes: number;
  percentStyle: OtelPercentStyle;
  attributeStyle: OtelAttributeStyle;
  maxRequestsPerSecond: number | null;
  defaultPath: string;
  authHeader: string;
  authPrefix: string;
}

export class OtelPlatformPreset {
  platform: OtelPlatform;
  label: string;
  endpointHint: string;
  supported: boolean;
  quirks: OtelQuirks;
}

export class OtelExportSelectionBase {
  otel_selection_id?: string;
  class: string;
  hw_type?: string;
  subsystem: string;
  granularity: OtelGranularity;
  metrics: string[];
  configuration?: string[];
  enabled?: boolean;
  custom_group_id?: string;
}

export class OtelExportSelection extends OtelExportSelectionBase {
  groups: ItemGroup[];
}

export class OtelExportSelectionDetail extends OtelExportSelectionBase {
  groups: CustomGroupItemGroup[];
}

export class OtelDestinationBase {
  otel_destination_id?: string;
  label: string;
  platform: OtelPlatform;
  endpoint: string;
  enabled?: boolean;
  interval_minutes?: number;
  headers?: Record<string, string>;
}

export class CreateOtelDestinationDTO extends OtelDestinationBase {
  selections: OtelExportSelection[];
  api_token?: string;
}

export class UpdateOtelDestinationDTO extends CreateOtelDestinationDTO {}

export class OtelDestinationDetail extends OtelDestinationBase {
  selections: OtelExportSelectionDetail[];
  has_token: boolean;
  created?: Date;
  updated?: Date;
}

export class OtelVolumeEstimate {
  items: number;
  metrics: number;
  granularity: OtelGranularity;
  dataPointsPerMinute: number;
  dataPointsPerDay: number;
}

export type OtelAggregate = 'avg' | 'max' | 'sum';

export class OtelPlanColumn {
  column: string;
  name: string;
  unit: string;
  scale?: number;
  aggregate: OtelAggregate;
  granularities: OtelGranularity[];
  label?: string;
}

export class OtelPlanTable {
  table: string;
  overflow: string[];
  class: string;
  hw_type: string;
  subsystem: string;
  minGranularity: OtelGranularity;
  granularities: OtelGranularity[];
  columns: OtelPlanColumn[];
}

export class OtelPlan {
  version: string;
  planHash: string;
  instrument: string;
  timeColumn: string;
  tables: OtelPlanTable[];
  unmapped: { table: string; columns: string[]; }[];
}

export class OtelPlanResponseDTO extends BasicResponseDTO {
  data: OtelPlan;
}

export class OtelExportSource {
  hostcfg_id: string;
  item_ids: string[];
}

export class OtelExporterDestination {
  otel_destination_id: string;
  label: string;
  platform: OtelPlatform;
  endpoint: string;
  interval_minutes: number;
  headers: Record<string, string>;
  quirks: OtelQuirks;
  selections: OtelExporterSelection[];
}

export class OtelExporterSelection extends OtelExportSelectionBase {
  sources: OtelExportSource[];
}

export class OtelExporterDestinationsResponseDTO extends BasicResponseDTO {
  data: OtelExporterDestination[];
}

export class OtelResourceRoute {
  otel_destination_id: string;
  granularity: OtelGranularity;
  metrics: string[];
  configuration?: string[];
}

export class OtelResource {
  item_id: string;
  hostcfg_id?: string;
  attributes: Record<string, string>;
  routes: OtelResourceRoute[];
  deleted?: boolean;
  revision: string;
}

export class OtelResources {
  resources: OtelResource[];
  unknown?: string[];
  next?: string;
}

export class OtelResourcesResponseDTO extends BasicResponseDTO {
  data: OtelResources;
}

export class OtelChanges {
  itemIds: string[];
  revision: string;
}

export class OtelChangesResponseDTO extends BasicResponseDTO {
  data: OtelChanges;
}

export class OtelDestinationsResponseDTO extends BasicResponseDTO {
  data: OtelDestinationDetail[];
}

export class OtelDestinationResponseDTO extends BasicResponseDTO {
  data: OtelDestinationDetail;
}

export class OtelPlatformsResponseDTO extends BasicResponseDTO {
  data: OtelPlatformPreset[];
}

export class OtelVolumeEstimateResponseDTO extends BasicResponseDTO {
  data: OtelVolumeEstimate;
}

/** Unsaved form values; with `otel_destination_id`, missing fields and an `undefined` api_token fall back to the stored destination */
export class OtelTestDestinationDTO {
  otel_destination_id?: string;
  platform?: OtelPlatform;
  endpoint?: string;
  api_token?: string;
  headers?: Record<string, string>;
}

export class OtelTestResponseDTO extends BasicResponseDTO {
  data: ITestSection[];
}
