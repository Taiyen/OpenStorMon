import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VspgPort = createSchema({
  schema: 'metrics',
  name: 'metrics_vspg_port',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: { automaticMax: true },
    resp_t: {},
    block_size: {},
    initiator_io_rate: {},
    initiator_data_rate: {},
    initiator_resp_t: {},
  },
  tmpColumns: { avg: [0, 15] },
});
