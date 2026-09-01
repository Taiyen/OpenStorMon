import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_ethport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
