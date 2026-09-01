import { createSchema } from '../CustomSchema';

export const XenserverStorage = createSchema({
  schema: 'metrics',
  name: 'metrics_xenserver_storage',
  override: { withoutMinValues: true },
  columns: {
    io_throughput_read: {},
    io_throughput_write: {},
    io_throughput_total: {},
    iops_read: {},
    iops_write: {},
    iops_total: {},
    iowait: {},
    read: {},
    write: {},
    read_latency: {},
    write_latency: {},
    physical_capacity_total: {},
    physical_capacity_used: {},
    physical_capacity_free: {},
    physical_capacity_used_percent: {},
  },
  tmpColumns: { avg: [4, 15] },
});
