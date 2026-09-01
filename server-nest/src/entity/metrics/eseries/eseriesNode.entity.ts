import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EseriesNode = createSchema({
  schema: 'metrics',
  name: 'metrics_eseries_node',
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
    cpu_system: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
