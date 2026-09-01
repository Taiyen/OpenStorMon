import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NimbleEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_nimble_ethport',
  override: defaultStorageDefinition,
  columns: {
    read_packet: {},
    write_packet: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    read_error: {},
    write_error: {},
    data_rate: { automaticMax: true },
    packet_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
