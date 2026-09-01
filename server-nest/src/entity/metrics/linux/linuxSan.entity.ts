import { createSchema } from '../CustomSchema';

export const LinuxSan = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_san',
  columns: {
    recv_bytes: {},
    trans_bytes: {},
    iops_write: {},
    iops_read: {},
    san_error: {},
    resp_t_r: {},
    resp_t_w: {},
    rx_power: {},
    tx_power: {},
  },
  tmpColumns: { avg: [2, 7] },
});
