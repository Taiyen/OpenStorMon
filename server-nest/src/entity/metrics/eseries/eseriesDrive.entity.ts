import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EseriesDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_eseries_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
