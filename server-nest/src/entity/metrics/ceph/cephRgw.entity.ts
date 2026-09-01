import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephRgw = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_rgw',
  override: defaultStorageDefinition,
  columns: {
    cache_hit: {},
    cache_hit_keystone: {},
    cache_miss: {},
    cache_miss_keystone: {},
    failed_request: {},
    get: {},
    get_b: {},
    put: {},
    put_b: {},
    request: {},
  },
  tmpColumns: { avg: [0, 7] },
});
