import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const gpfsPort = createSchema({
  schema: 'metrics',
  name: 'metrics_gpfs_port',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    drop_rate: {},
    error_rate: {},
    packet_rate: {},
    read: { automaticMax: true },
    read_drop: {},
    read_error: {},
    read_packet: {},
    write: { automaticMax: true },
    write_drop: {},
    write_error: {},
    write_packet: {},
  },
  tmpColumns: { avg: [0, 15] },
});
