import { createSchema } from '../CustomSchema';

export const ProxmoxNodeVm = createSchema({
  schema: 'metrics',
  name: 'metrics_proxmox_node_vm',
  columns: {
    cpu_utilization_percent: {},
    cpu_utilization_cores: {},
  },
  tmpColumns: { avg: [0, 1] },
});