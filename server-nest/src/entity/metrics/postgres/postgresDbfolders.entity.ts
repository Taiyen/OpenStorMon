import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const PostgresDbfolders = createSchema({
  schema: 'metrics',
  name: 'metrics_postgres_dbfolders',
  override: defaultDatabaseDefinition,
  columns: {
    buffersclean: {},
    buffersbackend: {},
    bufferscheckpoint: {},
    checkpointstimed: {},
    checkpointsreq: {},
  },
  tmpColumns: { avg: [0, 7] },
});
