import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XtremioVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_xtremio_volume',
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
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
  },
  tmpColumns: { avg: [0, 11] },
});
