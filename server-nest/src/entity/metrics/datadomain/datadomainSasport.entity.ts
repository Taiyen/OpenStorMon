import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainSasport = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_sasport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
