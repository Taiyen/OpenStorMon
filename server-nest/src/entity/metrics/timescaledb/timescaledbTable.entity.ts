import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const TimescaledbTable = createSchema({
  schema: 'metrics',
  name: 'metrics_timescaledb_table',
  override: defaultDatabaseDefinition,
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
