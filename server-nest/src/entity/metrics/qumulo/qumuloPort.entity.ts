import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const qumuloPort = createSchema({
  schema: 'metrics',
  name: 'metrics_qumulo_port',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
