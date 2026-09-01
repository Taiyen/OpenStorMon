import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EcsBucket = createSchema({
  schema: 'metrics',
  name: 'metrics_ecs_bucket',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    size: {},
    delta_size: {},
    soft_quota: {},
    hard_quota: {},
    capacity_free: {},
    object_total: {},
    object_created: {},
    object_deleted: {},
  },
  tmpColumns: { avg: [0, 7] },
});
