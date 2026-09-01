import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephObjecter = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_objecter',
  override: defaultStorageDefinition,
  columns: {
    read_ops: {},
    write_ops: {},
    ops_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
