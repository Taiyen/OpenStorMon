import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerstoreVolumeGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_powerstore_volume_group',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
