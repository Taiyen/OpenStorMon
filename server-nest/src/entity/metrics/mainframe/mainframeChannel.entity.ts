import { createSchema } from '../CustomSchema';

export const CmcServeros = createSchema({
  schema: 'metrics',
  name: 'metrics_mainframe_channel',
  columns: {
    channel_usage: {},
  },
  tmpColumns: { avg: [0, 7] },
});
