import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NetappEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_netapp_ethport',
  override: defaultStorageDefinition,
  columns: {
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    packet_rate: {},
    read_packet: {},
    write_packet: {},
    read_error: {},
    write_error: {},
  },
  tmpColumns: { avg: [0, 15] },
});
