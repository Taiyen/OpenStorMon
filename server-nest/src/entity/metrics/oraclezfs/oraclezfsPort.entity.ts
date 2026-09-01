import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsPort = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_port',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
