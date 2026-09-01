import { createSchema } from '../CustomSchema';

export const PowerGeneric = createSchema({
  schema: 'metrics',
  name: 'metrics_power_generic',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
