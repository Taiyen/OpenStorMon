import { createSchema } from '../CustomSchema';

export const WindowsS2d_disk = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_s2d_disk',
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
  },
  tmpColumns: { avg: [0, 7] },
});
