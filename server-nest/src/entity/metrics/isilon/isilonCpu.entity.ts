import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cpu_user: {},
    cpu_busy: { automaticMax: true },
    cpu_idle: {},
  },
  tmpColumns: { avg: [0, 3] },
});
