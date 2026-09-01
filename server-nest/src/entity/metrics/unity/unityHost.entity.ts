import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityHost = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_host',
  override: defaultStorageDefinition,
  columns: {
    write_io: {},
    read_io: {},
    write: {},
    read: {},
    block_size_w: {},
    block_size: {},
    io_rate: {},
    block_size_r: {},
    data_rate: {},
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
