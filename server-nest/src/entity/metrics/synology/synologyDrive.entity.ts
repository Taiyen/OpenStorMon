import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologyDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_drive',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    util: {},
  },
  tmpColumns: { avg: [0, 3] },
});
