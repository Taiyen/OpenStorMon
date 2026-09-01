import { createSchema } from '../CustomSchema';

export const SolarisSanCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_sancdom',
  columns: {
    io_read: {},
    io_write: {},
    bytes_read: {},
    bytes_write: {},
    resp_time: {},
  },
  tmpColumns: { avg: [0, 7] },
});
