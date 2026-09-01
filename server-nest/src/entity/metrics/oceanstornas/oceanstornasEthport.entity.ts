import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstornasEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstornas_ethport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 7] },
});
