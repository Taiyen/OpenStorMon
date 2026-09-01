import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorpacificNode = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstorpacific_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cache_usage_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
