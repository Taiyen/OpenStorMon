import { createSchema } from '../CustomSchema';

export const DatabaseTable = createSchema({
  schema: 'metrics',
  name: 'metrics_database_table',
  override: {
    minInterval: 5,
  },
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
