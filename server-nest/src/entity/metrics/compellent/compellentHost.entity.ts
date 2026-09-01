import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CompellentHost = createSchema({
  schema: 'metrics',
  name: 'metrics_compellent_host',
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
    xfer_resp_t: {},
    qos_resp_t: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
