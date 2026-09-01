import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DothillNode = createSchema({
  schema: 'metrics',
  name: 'metrics_dothill_node',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    r_cache_hit: {},
    w_cache_hit: {},
    r_cache_hit_io: {},
    w_cache_hit_io: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
