import { createSchema } from '../CustomSchema';

export const NutanixCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_cluster',
  columns: {
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    ssd_capacity_used: {},
    ssd_capacity_free: {},
    ssd_capacity_total: {},
    cpu_utilization_percent: {},
    memory_usage: {},
    memory_used: {},
    capacity_used_percent: {},
    ssd_capacity_used_percent: {},
  },
  tmpColumns: { avg: [5, 7] },
});
