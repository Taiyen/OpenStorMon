import { createSchema } from '../CustomSchema';

export const OvirtVmNic = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_vm_nic',
  columns: {
    network_received: {},
    network_transmitted: {},
  },
  tmpColumns: { avg: [1, 7] },
});
