import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgHostGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_host_group',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: {},
    resp_t: {},
    block_size: {},
  },
  tmpColumns: { avg: [0, 11] },
});
