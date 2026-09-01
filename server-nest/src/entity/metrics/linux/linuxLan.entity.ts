import { createSchema } from '../CustomSchema';

export const LinuxLan = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_lan',
  columns: {
    recv_bytes: {},
    trans_bytes: {},
    recv_packets: {},
    trans_packets: {},
    lan_error: {},
  },
  tmpColumns: { avg: [0, 7] },
});
