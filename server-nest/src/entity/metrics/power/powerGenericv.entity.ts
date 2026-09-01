import { createSchema } from '../CustomSchema';

export const PowerGenericv = createSchema({
  schema: 'metrics',
  name: 'metrics_power_genericv',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
