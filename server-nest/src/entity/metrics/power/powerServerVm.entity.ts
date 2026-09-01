import { createSchema } from '../CustomSchema';

export const PowerServerVm = createSchema({
  schema: 'metrics',
  name: 'metrics_power_server_vm',
  columns: {
    cpu_physical_cores: { automaticMax: true },
    cpu_physical_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    cpu_utilization_percent: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 7] },
});
