import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_drive',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
