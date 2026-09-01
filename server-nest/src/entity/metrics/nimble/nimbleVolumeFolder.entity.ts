import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NimbleVolumeFolder = createSchema({
  schema: 'metrics',
  name: 'metrics_nimble_volume_folder',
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
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
