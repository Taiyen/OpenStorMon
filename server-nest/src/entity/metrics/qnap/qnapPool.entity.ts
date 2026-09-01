import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapPool = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: { nullable: false },
    capacity_used: { nullable: false },
    capacity_free: { nullable: false },
    capacity_used_percent: { nullable: false },
    data_rate: { automaticMax: true },
    io_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
