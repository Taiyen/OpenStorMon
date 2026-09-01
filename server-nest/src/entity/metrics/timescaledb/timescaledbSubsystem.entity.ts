import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const TimescaledbSubsystem = createSchema({
  schema: 'metrics',
  name: 'metrics_timescaledb_subsystem',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
