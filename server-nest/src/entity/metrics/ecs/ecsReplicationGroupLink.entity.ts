import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EcsReplicationGroupLink = createSchema({
  schema: 'metrics',
  name: 'metrics_ecs_replication_group_link',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
