import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XivVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_xiv_volume',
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
    capacity_total: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 11] },
});
