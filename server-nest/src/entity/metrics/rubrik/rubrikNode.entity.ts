import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const RubrikNode = createSchema({
  schema: 'metrics',
  name: 'metrics_rubrik_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    network_rx: {},
    network_tx: {},
    network_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
