import { createSchema } from '../CustomSchema';

export const WindowsCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_cluster',
  override: { withoutMinValues: true },
  columns: {
    cpu_usage: {},
    avail_m_bytes: {},
    cache_bytes: {},
    used_bytes: {},
    vCPU: {},
    memory_percent: {},
  },
  tmpColumns: { avg: [1, 3] },
});
