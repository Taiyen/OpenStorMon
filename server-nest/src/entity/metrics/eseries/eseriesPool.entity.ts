import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EseriesPool = createSchema({
  schema: 'metrics',
  name: 'metrics_eseries_pool',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
