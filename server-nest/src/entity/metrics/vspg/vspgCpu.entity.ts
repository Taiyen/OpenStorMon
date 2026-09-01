import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    write_pending_percent: {},
    cache_usage_percent: {},
    cache_allocated_size: {},
  },
  tmpColumns: { avg: [0, 3] },
});
