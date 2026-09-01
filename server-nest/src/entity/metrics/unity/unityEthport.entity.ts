import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityEthport = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_ethport',
  override: defaultStorageDefinition,
  columns: {
    write: { automaticMax: true },
    read: { automaticMax: true },
    read_packet: {},
    data_rate: { automaticMax: true },
    packet_rate: {},
    write_packet: {},
  },
  tmpColumns: { avg: [0, 7] },
});
