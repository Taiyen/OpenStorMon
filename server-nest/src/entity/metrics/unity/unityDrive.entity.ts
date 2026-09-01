import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_drive',
  override: defaultStorageDefinition,
  columns: {
    resp_t: {},
    write: {},
    write_io: {},
    read_io: {},
    io_rate: {},
    read: {},
    data_rate: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 7] },
});
