import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const _3parCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_3par_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cpu_user: {},
    cpu_idle: {},
    cpu_compress: {},
  },
  tmpColumns: { avg: [0, 3] },
});
