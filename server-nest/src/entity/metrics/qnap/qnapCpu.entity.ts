import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cpu_user: {},
    cpu_idle: {},
    cpu_wait: {},
    cpu_other: {},
    memory_used: {},
    memory_free: {},
  },
  tmpColumns: { avg: [0, 3] },
});
