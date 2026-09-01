import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityNas = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_nas',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    data_rate: {},
    capacity_used: {},
    write_io: {},
    read_io: {},
    capacity_total: {},
    write: {},
    read: {},
    io_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
