import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const OracledbDatafile = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_datafile',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    io_rate: {},
    write: {},
    read: {},
    rw_ratio: {},
    latency_read: {},
    latency_write: {},
    size: {},
    capacity_free: {},
    capacity_used: {},
    capacity_total: {},
    capacity_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
