import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const ScalityringPool = createSchema({
  schema: 'metrics',
  name: 'metrics_scalityring_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_stored: {},
    capacity_used_percent: {},
    get_ops_rate: {},
    put_ops_rate: {},
    delete_ops_rate: {},
    ops_rate: {},
    get_data_rate: {},
    put_data_rate: {},
    data_rate: { automaticMax: true },
    get_resp_t: {},
    put_resp_t: {},
    delete_resp_t: {},
    resp_t: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 10] },
});
