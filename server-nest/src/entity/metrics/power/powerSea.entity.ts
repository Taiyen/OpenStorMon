import { createSchema } from '../CustomSchema';

export const PowerSea = createSchema({
  schema: 'metrics',
  name: 'metrics_power_sea',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
