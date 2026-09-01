import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgCache = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_cache',
  override: defaultStorageDefinition,
  columns: {
    write_pending_percent: {},
    cache_usage_percent: {},
    cache_allocated_size: {},
    cpu_system: {},
  },
  tmpColumns: { avg: [0, 7] },
});
