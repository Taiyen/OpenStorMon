import { createSchema } from '../CustomSchema';

export const DatabaseSchema = createSchema({
  schema: 'metrics',
  name: 'metrics_database_schema',
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
