import { createSchema } from '../CustomSchema';

export const CmcServeros = createSchema({
  schema: 'metrics',
  name: 'metrics_mainframe_nic',
  columns: {
    bytes_sent: {},
    bytes_received: {},
    bytes_per_second_sent: {},
    bytes_per_second_received: {},
  },
  tmpColumns: { avg: [0, 19] },
});
