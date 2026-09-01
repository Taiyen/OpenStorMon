import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_busy: { automaticMax: true },
    cpu_system: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 3] },
});
