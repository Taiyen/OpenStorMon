import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const truenasPort = createSchema({
  schema: 'metrics',
  name: 'metrics_truenas_port',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    error_rate: {},
    packet_rate: {},
    read: { automaticMax: true },
    read_error: {},
    read_packet: {},
    write: { automaticMax: true },
    write_error: {},
    write_packet: {},
  },
  tmpColumns: { avg: [0, 15] },
});
