import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashOst = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_ost',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
