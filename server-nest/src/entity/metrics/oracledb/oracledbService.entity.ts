import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const OracledbService = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_service',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    sessions: {},
    sessions_active: {},
    sessions_blocked: {},
    calls: {},
    commits: {},
    rollbacks: {},
    executions: {},
    cursors: {},
    read: {},
    write: {},
    logical_reads: {},
    redo_size: {},
    db_time: {},
    db_cpu: {},
    wait_user_io: {},
    wait_concurrency: {},
    wait_cluster: {},
    wait_application: {},
  },
  tmpColumns: { avg: [0, 7] },
});
