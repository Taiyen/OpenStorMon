import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const MetronodeBeport = createSchema({
  schema: 'metrics',
  name: 'metrics_metronode_beport',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    read: {},
    write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
