import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityFs = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_fs',
  override: defaultStorageDefinition,
  columns: {
    write_io: {},
    read_io: {},
    io_rate: {},
    read: {},
    capacity_free: {},
    data_rate: {},
    write: {},
    capacity_used: {},
    capacity_total: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [3, 7] },
});
