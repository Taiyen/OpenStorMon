import { createSchema } from '../CustomSchema';

export const CmcPool = createSchema({
  schema: 'metrics',
  name: 'metrics_mainframe_processor',
  columns: {
    processor_usage: {},
    smt_usage: {},
    thread_0_usage: {},
    thread_1_usage: {},
  },
  tmpColumns: { avg: [0, 7] },
});
