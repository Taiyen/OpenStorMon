import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HnasVirtualServer = createSchema({
  schema: 'metrics',
  name: 'metrics_hnas_virtual_server',
  override: defaultStorageDefinition,
  columns: {
    ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 20] },
});
