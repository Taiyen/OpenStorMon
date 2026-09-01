import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephBluestore = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_bluestore',
  override: defaultStorageDefinition,
  columns: {
    commit_resp_t: {},
    resp_t_r: {},
    submit_resp_t: {},
    throttle_resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
