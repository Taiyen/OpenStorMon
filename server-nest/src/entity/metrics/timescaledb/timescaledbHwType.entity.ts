import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const TimescaledbHwType = createSchema({
  schema: 'metrics',
  name: 'metrics_timescaledb_hw_type',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
