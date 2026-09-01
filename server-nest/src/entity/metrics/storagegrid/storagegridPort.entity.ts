import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoragegridPort = createSchema({
  schema: 'metrics',
  name: 'metrics_storagegrid_port',
  override: defaultStorageDefinition,
  columns: {
    read_error: {},
    write_error: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    read_drop: {},
    write_drop: {},
    data_rate: { automaticMax: true },
    error_rate: {},
    drop_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
