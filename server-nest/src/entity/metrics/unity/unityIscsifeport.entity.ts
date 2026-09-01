import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityIscsifeport = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_iscsifeport',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    write_io: {},
    read_io: {},
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 7] },
});
