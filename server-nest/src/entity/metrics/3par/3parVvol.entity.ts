import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const _3parVvol = createSchema({
  schema: 'metrics',
  name: 'metrics_3par_vvol',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_w: {},
    resp_t_r: {},
  },
  tmpColumns: { avg: [0, 7] },
});
