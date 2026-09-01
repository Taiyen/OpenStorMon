import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NetappDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_netapp_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
