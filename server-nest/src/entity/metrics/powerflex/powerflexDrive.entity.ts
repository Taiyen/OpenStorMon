import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerflexDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_powerflex_drive',
  override: defaultStorageDefinition,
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
    r_cache_hit: {},
    rebalance_rate: {},
    rebuild_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
