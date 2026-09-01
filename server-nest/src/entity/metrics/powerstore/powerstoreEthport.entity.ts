import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const PowerstoreEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_powerstore_ethport',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_packet: {},
    write_packet: {},
    packet_rate: {},
    crc: {},
    buffer_error: {},
    error_rate: {},
  },
  tmpColumns: { avg: [0, 15] },
});
