import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_volume',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    io_rate: {},
    resp_t: {},
    capacity_total: { nullable: false },
    capacity_used: { nullable: false },
    capacity_free: { nullable: false },
    capacity_used_percent: { nullable: false },
  },
  tmpColumns: { avg: [0, 11] },
});
