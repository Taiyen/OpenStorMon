import { createSchema } from '../CustomSchema';

export const OraclevmVm = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_vm',
  columns: {
    cpu_utilization_cores: { automaticMax: true },
    cpu_utilization_percent: { automaticMax: true },
    cpu_count: {},
    used_mem: {},
    cpu_cores: {},
  },
  tmpColumns: { avg: [1, 7] },
});
