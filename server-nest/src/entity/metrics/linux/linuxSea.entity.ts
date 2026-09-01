import { createSchema } from '../CustomSchema';

export const LinuxSea = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_sea',
  columns: {
    recv_bytes: {},
    trans_bytes: {},
    recv_packets: {},
    trans_packets: {},
  },
});
