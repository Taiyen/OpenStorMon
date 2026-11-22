import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenascaleSystem = createSchema({
  schema: 'metrics',
  name: 'metrics_truenascale_system',
  override: defaultStorageDefinition,
  columns: {
    cache_hit: {},
    cache_hit_ratio: {},
    cache_l2_read: {},
    cache_l2_size: {},
    cache_l2_write: {},
    cache_miss: {},
    cache_prefetch_hit: {},
    cache_prefetch_miss: {},
    cache_size: {},
    memory_active: {},
    memory_free: {},
    memory_inactive: {},
    memory_total: {},
    memory_used: {},
    memory_used_percent: {},
    swap_free: {},
    swap_used: {},
    cpu_load_1m: {},
    cpu_load_5m: {},
  },
  tmpColumns: { avg: [0, 15] },
});
