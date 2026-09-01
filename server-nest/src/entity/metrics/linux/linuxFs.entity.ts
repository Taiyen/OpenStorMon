import { createSchema } from '../CustomSchema';

export const LinuxFs = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_fs',
  override: { withoutMinValues: true },
  columns: {
    fs_total: {},
    fs_used: {},
    fs_available: {},
    fs_usage: {},
  },
});
