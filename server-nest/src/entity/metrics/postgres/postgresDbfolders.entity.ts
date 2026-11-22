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
    checkpointwritetime: {},
    checkpointsynctime: {},
    frozenxidage: {},
    oldestpreparedage: {},
    inactiveslots: {},
    slotretainedbytes: {},
    archiverfailedcount: {},
  },
  tmpColumns: { avg: [7, 7] },
});
