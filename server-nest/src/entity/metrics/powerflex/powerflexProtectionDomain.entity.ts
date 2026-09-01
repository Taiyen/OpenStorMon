import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerflexProtectionDomain = createSchema({
  schema: 'metrics',
  name: 'metrics_powerflex_protection_domain',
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
    rebalance_pending: {},
    rebuild_rate: {},
    rebuild_pending: {},
  },
  tmpColumns: { avg: [0, 7] },
});
