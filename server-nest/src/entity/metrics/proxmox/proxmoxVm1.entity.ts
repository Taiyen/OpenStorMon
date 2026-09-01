import { createSchema } from '../CustomSchema';

// Overflow companion table for metrics_proxmox_vm. The main table has no free
// tmp slots (tmp6 -> memhost, tmp7 -> mem_util_host), so snapshot_count is
// stored here. Auto-created at startup by TableGenerator; metrics emitted under
// the 'vm' subsystem whose name matches a column here are routed to this table
// (see metrics-server app.service.ts saveMetrics).
export const ProxmoxVm1 = createSchema({
  schema: 'metrics',
  name: 'metrics_proxmox_vm_1',
  columns: {
    snapshot_count: {},
  },
  tmpColumns: { avg: [0, 17] },
});
