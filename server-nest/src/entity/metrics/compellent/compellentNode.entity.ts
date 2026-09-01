import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CompellentNode = createSchema({
  schema: 'metrics',
  name: 'metrics_compellent_node',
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
    cpu_system: { automaticMax: true },
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
