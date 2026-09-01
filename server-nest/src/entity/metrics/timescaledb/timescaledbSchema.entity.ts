import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const TimescaledbSchema = createSchema({
  schema: 'metrics',
  name: 'metrics_timescaledb_schema',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
