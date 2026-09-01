import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const MetronodeFeport = createSchema({
  schema: 'metrics',
  name: 'metrics_metronode_feport',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    block_size: {},
  },
  tmpColumns: { avg: [0, 7] },
});
