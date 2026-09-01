
export const EXPORT_FORMAT = {
  json: 'json',
  csv: 'csv',
  xlsx: 'xlsx',
} as const;

export const EXPORT_TYPE = {
  timeseries: 'timeseries',
  configuration: 'configuration',
  alerting: 'alerting',
  mapping: 'mapping',
  top: 'top',
  metrics: 'metrics',
} as const;

export const TOP_INTERVAL = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
} as const;

export const OPERATOR = {
  gt: 'gt',
  lt: 'lt',
  le: 'le',
  ge: 'ge',
  eq: 'eq',
} as const;

export const MAIL_FREQUENCY = {
  daily: 'daily',
  weekly: 'weekly',
  monthly: 'monthly',
  yearly: 'yearly',
} as const;

export enum ExporterValuesEnum {
  all = 'all',
  avg = 'avg',
  max = 'max',
  last = 'last',
}

export enum ExporterValuesInterval {
  HOUR = 'lastHour',
  DAY = 'lastDay',
  WEEK = 'lastWeek',
  MONTH = 'lastMonth',
  YEAR = 'lastYear',
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export const ExporterValuesIntervalMap = {
  [ExporterValuesInterval.HOUR]: HOUR,
  [ExporterValuesInterval.DAY]: DAY,
  [ExporterValuesInterval.WEEK]: WEEK,
  [ExporterValuesInterval.MONTH]: MONTH,
  [ExporterValuesInterval.YEAR]: YEAR,
} as const;

export const ExporterValues: Record<keyof typeof ExporterValuesEnum, string> = {
  [ExporterValuesEnum.all]: 'All',
  [ExporterValuesEnum.avg]: 'Average (Export the average value only)',
  [ExporterValuesEnum.max]: 'Max (Export the highest value only)',
  [ExporterValuesEnum.last]: 'Last (Export the last value only)',
};

export enum ExporterLimits {
  LIMIT_1M = 60 * 60 * 24 * 30,
  LIMIT_5M = 60 * 60 * 24 * 30 * 3,
  LIMIT_1H = 60 * 60 * 24 * 30 * 6,
  LIMIT_6H = 60 * 60 * 24 * 30 * 12,
  LIMIT_1D = 60 * 60 * 24 * 30 * 12 * 3,
}

export const GranularityIntervalMap = {
  '1m': 1,
  '5m': 5,
  '1h': 60,
  '6h': 360,
  '1d': 1440,
};