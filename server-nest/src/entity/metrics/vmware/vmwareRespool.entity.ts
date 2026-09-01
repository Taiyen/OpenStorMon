import { createSchema } from '../CustomSchema';

export const VmwareRespool = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_respool',
  columns: {
    cpu_usage: {},
    memory_shared: {},
    memory_zero: {},
    memory_baloon: {},
    memory_consumed: {},
    memory_overhead: {},
    memory_active: {},
    memory_granted: {},
    memory_compress: {},
    memory_swap: {},
    mem_cmprssion: {},
    mem_dcompress: {},
    cpu_limit: {},
    cpu_reservation: {},
    memory_limit: {},
    memory_reservation: {},
    cpu_usage_proc: {},
  },
  tmpColumns: { avg: [0, 7] },
});
