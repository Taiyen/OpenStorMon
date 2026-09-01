import { createSchema } from '../CustomSchema';

export const PowerSriovphysical = createSchema({
  schema: 'metrics',
  name: 'metrics_power_sriovphysical',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
