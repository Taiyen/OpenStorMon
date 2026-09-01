import { createSchema } from '../CustomSchema';

export const NutanixVm = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_vm',
  columns: {
    read_io_bandwidth: {},
    write_io_bandwidth: {},
    total_io_bandwidth: {},
    write_io_latency: {},
    read_io_latency: {},
    total_io_latency: {},
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    cpu_cores: {},
    memory_usage_percent: {},
    memory_used: {},
    memory_free: {},
    memory_total: {},
    read_io: {},
    write_io: {},
    total_io: {},
    received: {},
    transmitted: {},
    total_snapshots_size: {},
  },
  tmpColumns: { avg: [1, 7] },
});
