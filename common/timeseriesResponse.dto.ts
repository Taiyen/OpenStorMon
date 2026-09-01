import { BasicResponseDTO } from './basicResponse.dto';

export class PredictionDTO {
  metadata: {
    metric: string;
    item_id: string;
    command: string;
    frequency: string;
  };
  models: Record<string, PredictionModel>;
  real: Record<string, TimeseriesItem>;
}

export class PredictionModel {
  metadata: {
    label: string;
    start: number;
    end: number;
    interval: number;
    display: boolean;

    // model data
    description?: string;
    days_to_100_percent_fill?: number | string;
    days_to_90_percent_fill?: number | string; // capacity
    days_to_70_percent_fill?: number | string; // cpu
    slope?: number;
    std?: number;
    max_dif?: number;
    min_dif?: number;
  };
  timeseries: number[];
}

export class ItemParent {
  label: string;
  url?: string;
}

export class TimeseriesMetadata {
  name: string;
  parent?: ItemParent;
  uuid?: string;
  start?: number;
  end?: number;
  interval?: number;
  metric?: string;
  avg?: number;
  max?: number;
  min?: number;
  url?: string;
  description?: string;
}

export class TimeseriesItem {
  metadata = new TimeseriesMetadata();
  timeseries: object | number[];
}

export class TimeserieMetricMetadata {
  others?: number;
  items?: number;
  skipped?: number;
  withoutData?: number;
  deleted?: number;
}

export class TimeseriesDTO {
  metadata: {
    start: number;
    end: number;
    items: number;
    deleted: number;
    others: number;
    metrics?: {
      [metric: string]: TimeserieMetricMetadata
    }
  };
  metrics: Record<string, TimeseriesItem[]>
}

export class TimeseriesResponseDTO extends BasicResponseDTO {
  data: TimeseriesDTO;
}

export class PredictionResponseDTO extends BasicResponseDTO {
  data: PredictionDTO;
}
