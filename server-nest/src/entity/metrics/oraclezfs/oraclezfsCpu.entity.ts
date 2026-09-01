import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 3] },
});
