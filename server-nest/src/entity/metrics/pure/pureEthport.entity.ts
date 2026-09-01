import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PureEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_pure_ethport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    error_rate: {},
  },
  tmpColumns: { avg: [0, 11] },
});
