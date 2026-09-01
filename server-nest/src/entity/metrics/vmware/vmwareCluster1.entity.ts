import { createSchema } from '../CustomSchema';

export const VmwareCluster1 = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_cluster_1',
  columns: {
    md_capacity: {},
    md_capacity_reserved: {},
    md_capacity_reserved_proc: {},
    md_capacity_used: {},
    md_capacity_used_proc: {},
    ssd_capacity: {},
    ssd_capacity_reserved: {},
    ssd_capacity_reserved_proc: {},
    ssd_capacity_used: {},
    ssd_capacity_used_proc: {},
    vsan_iops_read: {},
    vsan_iops_write: {},
    vsan_congestion: {},
    vsan_latency_avg_read: {},
    vsan_latency_avg_write: {},
    vsan_oio: {},
    vsan_throughput_read: {},
    vsan_throughput_write: {},
  },
});
