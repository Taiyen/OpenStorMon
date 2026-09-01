import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashNode = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_user: {},
    cpu_system: { automaticMax: true },
    memory_total: {},
    memory_used: {},
    memory_free: {},
    memory_used_percent: {},
    system_capacity_total: {},
    system_capacity_used: {},
    system_capacity_free: {},
    system_capacity_used_percent: {},
    user_capacity_total: {},
    user_capacity_used: {},
    user_capacity_free: {},
    user_capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
