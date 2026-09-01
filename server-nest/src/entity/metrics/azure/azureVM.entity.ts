import { createSchema } from '../CustomSchema';

export const AzureVM = createSchema({
  schema: 'metrics',
  name: 'metrics_azure_vm',
  columns: {
    cpu_util: {},
    read_bytes: {},
    write_bytes: {},
    read_ops: {},
    write_ops: {},
    received_bytes: {},
    sent_bytes: {},
    freeMemory: {},
    usedMemory: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_free: {},
    capacity_used: {},
  },
  tmpColumns: { avg: [0, 7] },
});
