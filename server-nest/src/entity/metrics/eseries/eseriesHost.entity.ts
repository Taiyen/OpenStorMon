import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EseriesHost = createSchema({
  schema: 'metrics',
  name: 'metrics_eseries_host',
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
  },
  tmpColumns: { avg: [0, 7] },
});
