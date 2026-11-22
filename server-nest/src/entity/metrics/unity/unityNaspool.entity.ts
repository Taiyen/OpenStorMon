import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityNaspool = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_naspool',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: {},
    read: {},
    write: {},
    write_io: {},
    read_io: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [3, 7] },
});
