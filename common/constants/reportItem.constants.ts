export const REPORT_ITEM_FORMAT = {
  graph: 'graph',
  table: 'table',
  text: 'text',
  predefined: 'predefined'
} as const;

export const REPORT_ITEM_TYPE = {
  metric: 'metric',
  multi_metric: 'multi_metric',
  mapping: 'mapping',
  overview: 'overview',
  custom_group: 'custom_group',
  configuration: 'configuration',
  health_status: 'health_status',
  top: 'top',
  text: 'text',
  box: 'box',
  custom_table: 'custom_table',
} as const;

export const TOP_INTERVAL = {
  day: 'day',
  week: 'week',
  month: 'month',
  quarter: 'quarter',
  year: 'year',
} as const;

export const TOP_ORDER_BY_FIELD = {
  avg: 'avg',
  max: 'max',
} as const;

export const METRIC_VALUE_TYPE_FIELD = {
  avg: 'avg',
  max: 'max',
  latest: 'latest',
} as const;

export type ReportItemFormat = typeof REPORT_ITEM_FORMAT[keyof typeof REPORT_ITEM_FORMAT];
export type ReportItemType = typeof REPORT_ITEM_TYPE[keyof typeof REPORT_ITEM_TYPE];
export type TopInterval = typeof TOP_INTERVAL[keyof typeof TOP_INTERVAL];
export type TopOrderByField = typeof TOP_ORDER_BY_FIELD[keyof typeof TOP_ORDER_BY_FIELD];
export type MetricValueTypeField = typeof METRIC_VALUE_TYPE_FIELD[keyof typeof METRIC_VALUE_TYPE_FIELD];
