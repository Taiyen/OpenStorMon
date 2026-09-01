import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const Metronodedirector = createSchema({
  schema: 'metrics',
  name: 'metrics_metronode_director',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    read_io_b: {},
    write_io_b: {},
    io_rate: {},
    io_rate_b: {},
    read_b: {},
    write_b: {},
    data_rate: {},
    data_rate_b: {},
    read: {},
    write: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    cpu_busy: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
