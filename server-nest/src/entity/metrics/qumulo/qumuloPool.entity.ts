import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const qumuloPool = createSchema({
  schema: 'metrics',
  name: 'metrics_qumulo_pool',
  override: defaultStorageDefinition,
  columns: {
    capacity_free: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
    data_rate: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    read_io: { automaticMax: true },
    resp_t: { automaticMax: true },
    metadata_resp_t: {},
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    write: { automaticMax: true },
    write_io: { automaticMax: true },
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
