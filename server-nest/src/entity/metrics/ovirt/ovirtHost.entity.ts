import { createSchema } from '../CustomSchema';

export const OvirtHost = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_host',
  columns: {
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    user_cpu_utilization_percent: {},
    system_cpu_utilization_percent: {},
    ksm_cpu_utilization_percent: {},
    cpu_load: {},
    totals_vms_vcpus: {},
    cpu_cores: {},
    mem_percent: {},
    used_mem: {},
    free_mem: {},
    ksm_mem: {},
    used_swap: {},
    active_vms: {},
  },
  tmpColumns: { avg: [2, 7] },
});
