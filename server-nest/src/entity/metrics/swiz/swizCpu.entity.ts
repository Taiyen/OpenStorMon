import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizCpu = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_cpu',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    cpu_compress: {},
  },
  tmpColumns: { avg: [0, 3] },
});
