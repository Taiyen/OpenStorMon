import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const OracledbSqlstat = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_sqlstat',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    avg_elapsed_ms: {},
    avg_cpu_ms: {},
    avg_elapsed_s: {},
    avg_cpu_s: {},
    elapsed_time: {},
    cpu_time: {},
    executions: {},
    buffer_gets: {},
    disk_reads: {},
    rows_processed: {},
  },
  tmpColumns: { avg: [0, 7] },
});
