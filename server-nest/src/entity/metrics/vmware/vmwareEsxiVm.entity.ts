import { createSchema } from '../CustomSchema';

export const VmwareEsxiVm = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_esxi_vm',
  columns: {
    cpu_usage_proc: {},
    start_or_vmotion: { metricType: 'sum' },
  },
});
