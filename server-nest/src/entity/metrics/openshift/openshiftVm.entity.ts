import { createSchema } from '../CustomSchema';

export const OpenshiftVm = createSchema({
  schema: "metrics",
  name: "metrics_openshift_vm",
  override: {
    withoutMinValues: true,
  },
  columns: {
    cpu: {},
    memory_total: {},
    memory_free: {},
    memory_used: {},
    memory_usage: {},
    cpu_utilization_percent: {},
    cpu_utilization_cores: {},
    read: {},
    write: {},
    read_io: {},
    write_io: {},
    read_latency: {},
    write_latency: {},
    network_receive_bytes: {},
    network_transmit_bytes: {},
  },
  tmpColumns: { avg: [0, 7], max: [8, 9], sum: [10, 11] },
});
