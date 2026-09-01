import { createSchema } from '../CustomSchema';

export const OvirtHostNic = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_host_nic',
  columns: {
    network_received: {},
    network_transmitted: {},
  },
  tmpColumns: { avg: [1, 7] },
});
