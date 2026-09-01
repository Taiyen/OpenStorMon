import { createSchema } from '../CustomSchema';

export const As400Lan = createSchema({
  schema: 'metrics',
  name: 'metrics_as400_lan',
  columns: {
    total_bytes_recv: {},
    total_bytes_sent: {},
    total_packets_recv: {},
    total_packets_sent: {},
    total_inbound_packets_discarded: {},
    total_outbound_packets_discarded: {},
  },
  tmpColumns: { avg: [1, 7] },
});
