import { createSchema } from '../CustomSchema';

export const ProxmoxStorage = createSchema({
  schema: 'metrics',
  name: 'metrics_proxmox_storage',
  columns: {
    used: {},
    free: {},
    total: {},
    used_percent: {}
  },
  tmpColumns: { avg: [1, 7] },
});
