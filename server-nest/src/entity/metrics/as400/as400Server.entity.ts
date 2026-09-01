import { createSchema } from '../CustomSchema';

export const As400Server = createSchema({
  schema: 'metrics',
  name: 'metrics_as400_server',
  columns: {
    tmp8: { type: 'int2' },
    tmp9: { type: 'int2' },
    tmp10: { type: 'int2' },
    active_jobs_in_system: {},
    active_threads_in_system: {},
    jobs_in_system: {},
  },
  tmpColumns: { avg: [5, 7] },
});
