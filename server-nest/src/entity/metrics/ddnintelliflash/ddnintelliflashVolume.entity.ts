import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DdnintelliflashVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_ddnintelliflash_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    capacity_total: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
