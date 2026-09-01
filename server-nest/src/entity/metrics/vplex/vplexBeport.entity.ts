import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VplexBeport = createSchema({
  schema: 'metrics',
  name: 'metrics_vplex_beport',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    read: {},
    write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
