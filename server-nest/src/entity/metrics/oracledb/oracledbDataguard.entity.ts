import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const OracledbDataguard = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_dataguard',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    apply_lag: {},
    apply_gap: {},
    transport_gap: {},
  },
  tmpColumns: { avg: [0, 7] },
});
