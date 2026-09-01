import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const Ds8kRank = createSchema({
  schema: 'metrics',
  name: 'metrics_ds8k_rank',
  override: { ...defaultStorageDefinition, withoutMinValues: true },
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 11] },
});
