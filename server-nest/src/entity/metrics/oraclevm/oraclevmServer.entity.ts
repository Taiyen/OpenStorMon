import { createSchema } from '../CustomSchema';

export const OraclevmServer = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_server',
  columns: {
    cpu_utilization_cores: { automaticMax: true },
    cpu_utilization_percent: { automaticMax: true },
    cpu_count: {},
    cpu_cores: {},
    free_mem: {},
    used_mem: {},
    free_swap: {},
    mem_perc: {},
    total_mem: {},
  },
  tmpColumns: { avg: [1, 7] },
});
