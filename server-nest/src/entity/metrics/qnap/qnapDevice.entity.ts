import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_device',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    io_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    capacity_total: { nullable: false },
    capacity_used: { nullable: false },
    capacity_free: { nullable: false },
    capacity_used_percent: { nullable: false },
  },
  tmpColumns: { avg: [0, 15] },
});
