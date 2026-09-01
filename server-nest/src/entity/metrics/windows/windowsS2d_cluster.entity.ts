import { createSchema } from '../CustomSchema';

export const WindowsS2d_cluster = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_s2d_cluster',
  override: {
    withoutMinValues: true,
    interval: {
      "1m": {
        start_offset: '2 hours'
      },
      "5m": {
        start_offset: '2 hours'
      }
    }
  },
  columns: {
    read_io: {},
    write_io: {},
    read: {},
    write: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
  },
  tmpColumns: { avg: [0, 7] },
});
