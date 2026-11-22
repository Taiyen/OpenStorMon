import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PureVolume1 = createSchema({
  schema: 'metrics',
  name: 'metrics_pure_volume_1',
  override: defaultStorageDefinition,
  columns: {
    service_resp_t_w: {},
    queue_resp_t_w: {},
  },
  tmpColumns: { avg: [0, 10], max: [11, 12], sum: [13, 14] },
});
