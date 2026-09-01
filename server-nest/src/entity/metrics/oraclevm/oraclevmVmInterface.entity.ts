import { createSchema } from '../CustomSchema';

export const OraclevmVmInterface = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_vm_interface',
  columns: {
    network_received: {},
    network_transmitted: {},
  },
  tmpColumns: { avg: [0, 7] },
});
