import { createSchema } from '../CustomSchema';

export const ProxmoxNode1 = createSchema({
  schema: 'metrics',
  name: 'metrics_proxmox_node_1',
  columns: {
    mem_util_host: {},
    swap_util: {},
    rootused_percent: {},
  },
  tmpColumns: { avg: [1, 17] },
});
