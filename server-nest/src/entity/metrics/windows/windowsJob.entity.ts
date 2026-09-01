import { createSchema } from '../CustomSchema';

export const WindowsJob = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_job',
  override: { withoutMinValues: true },
  columns: {
    time_1_sec: {},
    time_difference: {},
    rss: {},
    vzs: {},
  },
  tmpColumns: { avg: [0, 3] },
});
