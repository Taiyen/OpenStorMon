import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonPort = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_port',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
