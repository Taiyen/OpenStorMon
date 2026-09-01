import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenasCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_truenas_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_idle: {},
    cpu_interrupt: {},
    cpu_nice: {},
    cpu_system: { automaticMax: true },
    cpu_user: {},
  },
  tmpColumns: { avg: [0, 15] },
});
