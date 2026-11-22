import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

// doc: server-nest/microservices/oracledb/README.md#waitclass-metrics
// doc: server-nest/microservices/oracledb/README.md#aas-time-per-second
// doc: server-nest/microservices/oracledb/README.md#without-min-values
export const OracledbWaitclass = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_waitclass',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    wait_time: {},
    wait_time_fg: {},
    waits: {},
    waits_fg: {},
    avg_wait_ms: {},
    avg_wait_ms_fg: {},
  },
  tmpColumns: { avg: [0, 7] },
});
