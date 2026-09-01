import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NimbleDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_nimble_drive',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    read: {},
    write_io: {},
    write: {},
    data_rate: {},
    io_rate: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
