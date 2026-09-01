import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export function createJobMetricsSchema(tableName: string) {
  return createSchema({
    schema: 'metrics',
    name: tableName,
    override: defaultBackupDefinition,
    columns: {
      jobs_status: {},
      jobs_avg_duration: {},
      jobs_last_duration: {},
      jobs_last_run: {},
      jobs_transferred: { metricType: 'sum' },
      jobs_unknown: {},
      jobs_none: {},
      jobs_success: {},
      jobs_warning: {},
      jobs_fail: {},
      jobs_active: {},
    },
    tmpColumns: { avg: [0, 9] },
  });
}

export function createCapacitySchema(tableName: string) {
  return createSchema({
    schema: 'metrics',
    name: tableName,
    override: defaultBackupDefinition,
    columns: {
      capacity_free: {},
      capacity_total: {},
      capacity_used: {},
      capacity_used_percent: {},
    },
    tmpColumns: { avg: [0, 9] },
  });
}
