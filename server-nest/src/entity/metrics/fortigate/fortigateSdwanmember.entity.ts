import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateSdwanmember = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_sdwanmember',
  override: defaultLANDefinition,
  columns: {
    resp_t: {},
    latency_jitter: {},
    packet_loss: {},
    data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    sessions_total: {},
  },
  tmpColumns: { avg: [0, 9] },
});
