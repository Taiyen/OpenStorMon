import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsHost = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_host',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_w: {},
    resp_t_r: {},
  },
  tmpColumns: { avg: [0, 7] },
});
