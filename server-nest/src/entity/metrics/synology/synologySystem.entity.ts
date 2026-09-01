import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologySystem = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_system',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: {},
    cpu_user: {},
    cpu_idle: {},
    cpu_gpu_util_percent: {},
    memory_used: {},
    memory_buffer: {},
    memory_cached: {},
    memory_total: {},
    memory_free: {},
    memory_reserved: {},
    memory_util_percent: {},
    memory_gpu_util_percent: {},
    memory_gpu_used: {},
    memory_gpu_free: {},
    memory_gpu_total: {},
  },
  tmpColumns: { avg: [0, 3] },
});
