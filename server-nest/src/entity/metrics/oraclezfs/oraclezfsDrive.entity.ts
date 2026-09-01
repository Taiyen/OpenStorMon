import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_drive',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
