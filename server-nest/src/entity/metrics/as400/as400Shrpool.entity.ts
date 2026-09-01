import { createSchema } from '../CustomSchema';

export const As400Shrpool = createSchema({
  schema: 'metrics',
  name: 'metrics_as400_shrpool',
  columns: {
    size: {},
    threads: {},
    database_pages: {},
    non_database_pages: {},
    database_faults: {},
    non_database_faults: {},
  },
  tmpColumns: { avg: [1, 7] },
});
