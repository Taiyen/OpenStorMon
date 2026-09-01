import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashExascaler = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_exascaler',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    cpu_user: {},
    cpu_system: {},
    memory_total: {},
    memory_used: {},
    memory_free: {},
    memory_used_percent: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
