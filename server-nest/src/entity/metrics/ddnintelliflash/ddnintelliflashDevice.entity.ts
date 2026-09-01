import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_device',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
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
