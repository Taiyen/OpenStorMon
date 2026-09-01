import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_ethport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 10] },
});
