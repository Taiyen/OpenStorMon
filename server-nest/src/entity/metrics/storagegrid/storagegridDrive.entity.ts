import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoragegridDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_storagegrid_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t_w: {},
    resp_t_r: {},
  },
  tmpColumns: { avg: [0, 7] },
});
