import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EcsReplicationGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_ecs_replication_group',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
