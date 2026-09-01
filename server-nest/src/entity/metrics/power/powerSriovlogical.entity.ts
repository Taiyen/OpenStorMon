import { createSchema } from '../CustomSchema';

export const PowerSriovlogical = createSchema({
  schema: 'metrics',
  name: 'metrics_power_sriovlogical',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
