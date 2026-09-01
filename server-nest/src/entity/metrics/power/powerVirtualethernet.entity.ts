import { createSchema } from '../CustomSchema';

export const PowerVirtualethernet = createSchema({
  schema: 'metrics',
  name: 'metrics_power_virtualethernet',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
    sentPhysicalBytes: {},
    receivedPhysicalBytes: {},
    sentPhysicalPackets: {},
    receivedPhysicalPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
