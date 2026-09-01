
export const MIGRATION_MODE = {
  existing: 'existing',
  newModel: 'newModel'
} as const

export type MigrationMode = typeof MIGRATION_MODE[keyof typeof MIGRATION_MODE];

export const TARGET_METRIC = {
  rPerf: 'rPerf',
  CPW: 'CPW',
  CPU: 'CPU'
} as const;

export type TargetMetric = typeof TARGET_METRIC[keyof typeof TARGET_METRIC];