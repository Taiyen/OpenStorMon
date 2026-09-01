import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const _3parCache = createSchema({
  schema: 'metrics',
  name: 'metrics_3par_cache',
  override: defaultStorageDefinition,
  columns: {
    r_cache_hit: {},
    w_cache_hit: {},
    cfc_dirty: {},
    del_ack: {},
  },
  tmpColumns: { avg: [0, 7] },
});
