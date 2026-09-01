import { EXPORT_FORMAT, EXPORT_TYPE, ExporterValuesEnum, ExporterValuesInterval, MAIL_FREQUENCY, OPERATOR, TOP_INTERVAL } from '@const/exporter.constants';
import { BasicResponseDTO } from './basicResponse.dto';
import { ItemGroup, ItemGroupWithLabels, ParentRegex, ParentTag } from './customGroup.dto';
import { GraphInterval, GraphTableProperty } from './pageResponse.dto';
import { Interval } from "./timeseriesRequest.dto";

export type ExportFormat = typeof EXPORT_FORMAT[keyof typeof EXPORT_FORMAT];
export type ExportType = typeof EXPORT_TYPE[keyof typeof EXPORT_TYPE];
export type TopInterval = typeof TOP_INTERVAL[keyof typeof TOP_INTERVAL];
export type Operator = typeof OPERATOR[keyof typeof OPERATOR];
export type MailFrequency = typeof MAIL_FREQUENCY[keyof typeof MAIL_FREQUENCY];

export class MetricFilter {
  operator: Operator
  value: number
  metric?: string;
  any: boolean; // if any value or all #1607
}

export class TypeFilter {
  hw_type: string
  subsystem: string
}

export class ConfigurationFilter {
  [key: string]: string
}

export class JsonResponse {
  metadata: {
    total: number
    interval: number
  }
  items: any[]
}

export class SaveExport extends ItemGroup {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  label: string
  format: ExportFormat
  type: ExportType
  data?: ExportTimeseriesRequestDTO | ExportConfigurationRequestDTO
  recurrence?: Recurrence
}

export class Export extends ItemGroupWithLabels {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  export_id: string
  last_run: string
  created: string
  label: string
  format: ExportFormat
  type: ExportType
  data?: ExportTimeseriesRequestDTO | ExportConfigurationRequestDTO
  recurrence?: Recurrence
}

export class Recurrence {
  rrule?: string
  freq: MailFrequency
  hour?: number[]
  weekday?: string[]
  month?: number[]
  setpos?: number
  month_day?: number
  year_day?: number
  week_number?: number
  tzid: string;
  mail?: string
  file?: boolean
}


export class ExporterHistoryResponseDTO extends BasicResponseDTO {
  data: Export[]
}

export class ExporterDetailResponseDTO extends BasicResponseDTO {
  data:
    | Export
    | {
      hw_type?: string
      subsystem?: string
    }
}

export class ExportBase extends ItemGroup {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;

  uuids?: string[]; // backward comp.
}

export class PublicExportDashboardGraphRequestDTO {
  dashboard_graph_id?: string;
  dashboard_item_id?: string;
  interval?: GraphInterval;
  tab?: string;
  subtab?: string;
  url?: string;
  tabId?: string;
}

export class PublicExportCapacityTableRequestDTO {
  tab?: string;
  subtab?: string;
  tabId?: string;
  url?: string;
  id?: string;
}

export class PublicExportTimeseriesRequestDTO extends ExportBase {
  start: number;
  end: number;
  metric: string[];
  format?: ExportFormat;
  overrideInterval?: Interval;
}

export class PublicExportTimeseriesAggregateRequestDTO implements Omit<PublicExportTimeseriesRequestDTO, 'start' | 'end'> {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  format?: ExportFormat;
  uuids?: string[];
  metric: string[];
  overrideInterval?: Interval;
  item_ids?: string[];
  regex?: string[];
  tags?: string[];
  exclude?: { regex?: string[]; item_ids?: string[]; tags?: string[]; };
  parents?: { intersection: boolean; tags?: ParentTag[]; item_ids?: string[]; regex?: ParentRegex[]; };
  values: ExporterValuesEnum;
  valuesInterval?: ExporterValuesInterval;
  start?: number;
  end?: number;
}


export class PublicExportMappingRequestDTO extends ExportBase {
  format?: ExportFormat;
}

export class PublicExportConfigurationRequestDTO extends ExportBase {
  properties: string[];
  format?: ExportFormat;
}

export class PublicExportCapacityRequestDTO extends ExportBase {
  format?: ExportFormat;
}

export class ExportTimeseriesRequestDTO extends ExportBase {
  interval?: boolean
  overrideInterval?: Interval;
  start?: number
  end?: number
  metric?: string[];
  values?: ExporterValuesEnum;
  metricFilter?: MetricFilter
  configuration?: ConfigurationFilter
  granularity?: string
  graphProperties?: GraphTableProperty[]
}


export class ExportMappingRequestDTO extends ExportBase { }

export class ExportCapacityRequestDTO extends ExportBase { }

export class ExportConfigurationRequestDTO extends ExportBase {
  properties?: string[];
}

export class ExportValuesRequestDTO {
  headers: string[];
  values: (string | number)[][];
}

export class ExportTopRequestDTO {
  uuids: string[];
  metric: string
  interval: TopInterval
}

export class ExportMetricsRequestDTO {
  hw_type: string
  subsystem: string
}

export type ExporterPartialPropTable = {
  values: { [item_id: string]: any[] },
  headers: string[]
}