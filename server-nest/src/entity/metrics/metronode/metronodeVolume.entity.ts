import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const MetronodeVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_metronode_volume',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    capacity_total: {},
    block_size: {},
  },
  tmpColumns: { avg: [0, 11] },
});
