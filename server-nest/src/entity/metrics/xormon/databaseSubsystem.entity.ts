import { createSchema } from '../CustomSchema';

export const DatabaseSubsystem = createSchema({
  schema: 'metrics',
  name: 'metrics_database_subsystem',
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 1] },
});
