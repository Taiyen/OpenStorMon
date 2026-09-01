import { createSchema } from '../CustomSchema';

export const OvirtVm = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_vm',
  columns: {
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    user_cpu_utilization_percent: {},
    system_cpu_utilization_percent: {},
    cpu_cores: {},
    mem_percent: {},
    used_mem: {},
    free_mem: {},
    buffered_mem: {},
    cached_mem: {},
  },
  tmpColumns: { avg: [1, 7] },
});
