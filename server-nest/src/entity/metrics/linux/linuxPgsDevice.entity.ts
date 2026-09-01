import { createSchema } from '../CustomSchema';

export const LinuxPgsDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_pgs_device',
  columns: {
    paging_usage_percent: {},
  },
  tmpColumns: { avg: [1, 6] },
});
