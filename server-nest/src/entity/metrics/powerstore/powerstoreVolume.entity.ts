import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerstoreVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_powerstore_volume',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    virtual_capacity_total: {},
    virtual_capacity_used: {},
    virtual_capacity_free: {},
  },
  tmpColumns: { avg: [0, 11] },
});
