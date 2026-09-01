import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XtremioDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_xtremio_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
