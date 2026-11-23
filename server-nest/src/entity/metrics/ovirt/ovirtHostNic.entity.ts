import { createSchema } from '../CustomSchema';

export const OvirtHostNic = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_host_nic',
  columns: {
    network_received: {},
    network_transmitted: {},
    network_received_percent: {},
    network_transmitted_percent: {},
    network_received_dropped: {},
    network_transmitted_dropped: {},
  },
  tmpColumns: { avg: [5, 7] },
});
