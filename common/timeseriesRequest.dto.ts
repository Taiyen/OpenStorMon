import { DELETED_ITEMS, TIMESERIES_TOP_ORDER } from '@const/timeseriesRequest.contants';
import { MetricAggregate } from "./pageResponse.dto";
export type TimeseriesTopOrder = typeof TIMESERIES_TOP_ORDER[keyof typeof TIMESERIES_TOP_ORDER];
export type DeletedItems = typeof DELETED_ITEMS[keyof typeof DELETED_ITEMS];

export class TimeseriesRequestDTO {
  uuid: string[];
  metrics: string[];
  start: number;
  end: number;
  func?: MetricAggregate;
  path?: string
}

export class TimeseriesRequestParams {
  top?: number;
  order?: TimeseriesTopOrder;
  fixed?: string[];
  parent?: string;
  interval?: Interval;
  deleted?: DeletedItems;
  skipNull?: boolean;
}

export class PredictionBase {
  item_id: string;
  command: string;
  frequency: string;
  interval: 'year' | 'month';
  max: number;
}

export class PredictionRequestDTO extends PredictionBase {
  metric: string;
  other_metrics: string[];
}

export type Interval = 1 | 5 | 20 | 60 | 360 | 1440;

