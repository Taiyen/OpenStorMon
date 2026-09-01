import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsCache = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_cache',
  override: defaultStorageDefinition,
  columns: {
    r_cache_hit: {},
    w_cache_hit: {},
    cfc_dirty: {},
    del_ack: {},
    //#asd
    arc_hitratio: {},
    prefetched_metadata_hits: {},
    metadata_misses: {},
    ARC_headers: {},
    data_hits: {},
    data_misses: {},
    prefetched_data_hits: {},
    metadata_hits: {},
    ARC_other: {},
    arc_size: {},
    ARC_data: {},
  },
  tmpColumns: { avg: [0, 7] },
});
