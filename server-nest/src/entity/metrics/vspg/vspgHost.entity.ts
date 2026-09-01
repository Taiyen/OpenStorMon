import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgHost = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_host',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: {},
    resp_t: {},
    block_size: {},
  },
  tmpColumns: { avg: [0, 7] },
});
