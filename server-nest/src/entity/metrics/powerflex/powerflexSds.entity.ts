import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerflexSds = createSchema({
  schema: 'metrics',
  name: 'metrics_powerflex_sds',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    r_cache_hit: {},
    rebalance_rate: {},
    rebuild_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
