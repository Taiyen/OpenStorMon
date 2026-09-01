import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephRocksdb = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_rocksdb',
  override: defaultStorageDefinition,
  columns: {
    get: {},
    get_resp_t: {},
    submit_resp_t: {},
    sync_resp_t: {},
    submit_transaction: {},
    submit_transaction_sync: {},
  },
  tmpColumns: { avg: [0, 7] },
});
