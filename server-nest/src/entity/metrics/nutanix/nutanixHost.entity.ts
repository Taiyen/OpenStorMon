import { createSchema } from '../CustomSchema';

export const NutanixHost = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_host',
  columns: {
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    memory_usage: {},
    memory_used: {},
    memory_free: {},
    cpu_cores: {},
    memory_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    total_io: {},
    read_io: {},
    write_io: {},
    total_io_bandwidth: {},
    total_io_latency: {},
  },
});
