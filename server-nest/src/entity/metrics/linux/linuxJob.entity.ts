import { createSchema } from '../CustomSchema';

export const LinuxJob = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_job',
  override: { withoutMinValues: true },
  columns: {
    time_1_sec: {},
    time_difference: {},
    rss: {},
    vzs: {},
  },
});
