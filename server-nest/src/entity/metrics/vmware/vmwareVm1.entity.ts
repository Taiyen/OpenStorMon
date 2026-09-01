import { createSchema } from '../CustomSchema';

export const VmwareVm1 = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_vm_1',
  columns: {
    cpu_costop_sec: { metricType: 'sum' },
  },
  tmpColumns: { sum: [0, 2], max: [3, 6] },
});
