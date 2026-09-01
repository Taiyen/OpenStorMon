import { createSchema } from '../CustomSchema';

export const DatabaseHwType = createSchema({
  schema: 'metrics',
  name: 'metrics_database_hw_type',
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
