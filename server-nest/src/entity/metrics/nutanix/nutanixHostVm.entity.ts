import { createSchema } from '../CustomSchema';

export const NutanixHostVm = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_host_vm',
  columns: {
    cpu_utilization_percent: {},
    cpu_utilization_cores: {},
  },
  tmpColumns: { avg: [0, 1] },
});
