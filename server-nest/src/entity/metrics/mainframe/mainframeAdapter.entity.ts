import { createSchema } from '../CustomSchema';

export const CmcServeros = createSchema({
  schema: 'metrics',
  name: 'metrics_mainframe_adapter',
  columns: {
    adapter_usage: {},
  },
  tmpColumns: { avg: [0, 19] },
});
