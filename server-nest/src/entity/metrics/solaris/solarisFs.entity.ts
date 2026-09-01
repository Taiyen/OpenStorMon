import { createSchema } from '../CustomSchema';

export const SolarisFs = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_fs',
  override: { withoutMinValues: true },
  columns: {
    fs_total: {},
    fs_used: {},
    fs_available: {},
    fs_usage: {},
  },
  tmpColumns: { avg: [0, 4] },
});
