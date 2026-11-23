import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxRdfa = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_rdfa',
  override: defaultStorageDefinition,
  columns: {
    replication_cycle_time: {},
    replication_out: {},
    replication_out_io: {},
    replication_resp_t: {},
    replication_pending: {},
  },
  tmpColumns: { avg: [0, 10], max: [11, 12], sum: [13, 14] },
});
