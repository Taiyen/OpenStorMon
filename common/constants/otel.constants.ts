export const OTEL_PLATFORM = {
  generic_otlp: 'generic_otlp',
  collector: 'collector',
  grafana: 'grafana',
  datadog: 'datadog',
  dynatrace: 'dynatrace',
  new_relic: 'new_relic',
  elastic: 'elastic',
} as const;

export const OTEL_SUBSYSTEM_FIRST_CLASSES: readonly string[] = ['storage', 'san'];

export const OTEL_ENCODING = {
  json: 'json',
  protobuf: 'protobuf',
} as const;

export const OTEL_PROTOCOL = {
  http: 'http',
  grpc: 'grpc',
} as const;

export const OTEL_GRANULARITY = {
  '1m': '1m',
  '5m': '5m',
  '20m': '20m',
  '1h': '1h',
  '6h': '6h',
  '1d': '1d',
} as const;

export const OTEL_GRANULARITY_ORDER = ['1m', '5m', '20m', '1h', '6h', '1d'] as const;

export const OTEL_GRANULARITY_SECONDS: { [key in keyof typeof OTEL_GRANULARITY]: number } = {
  '1m': 60,
  '5m': 300,
  '20m': 1200,
  '1h': 3600,
  '6h': 21600,
  '1d': 86400,
};

// 1m is an aggregate view too; the unsuffixed raw table is never read
export const OTEL_GRANULARITY_SUFFIX: { [key in keyof typeof OTEL_GRANULARITY]: string } = {
  '1m': '_1m',
  '5m': '_5m',
  '20m': '_20m',
  '1h': '_1h',
  '6h': '_6h',
  '1d': '_1d',
};

export const OTEL_TIME_COLUMN = 'bucket';

export const OTEL_PERCENT_STYLE = {
  percent: 'percent',
  ratio: 'ratio',
} as const;

export const OTEL_ATTRIBUTE_STYLE = {
  dotted: 'dotted',
  underscored: 'underscored',
} as const;
