import { createSchema } from '../CustomSchema';

export const FusioncomputeCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_fusioncompute_cluster',
  override: { withoutMinValues: true },
  columns: {
    cpu_utilization_percent: {},
    memory_used_percent: {},
    disk_used_percent: {},
    disk_io_in: {},
    disk_io_out: {},
    nic_byte_in_usage_percent: {},
    nic_byte_out_usage_percent: {},
    nic_byte_in: {},
    nic_byte_out: {},
    domu_memory_total: {},
    domu_memory_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
