import { createSchema } from '../CustomSchema';

export const PowerHea = createSchema({
  schema: 'metrics',
  name: 'metrics_power_hea',
  columns: {
    sentBytes: {},
    receivedBytes: {},
    sentPackets: {},
    receivedPackets: {},
  },
  tmpColumns: { avg: [0, 7] },
});
