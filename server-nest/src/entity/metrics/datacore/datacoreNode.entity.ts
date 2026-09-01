import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreNode = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_node',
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
    r_cache_miss: {},
    w_cache_miss: {},
  },
  tmpColumns: { avg: [0, 7] },
});
