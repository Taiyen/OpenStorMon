import { createSchema } from '../CustomSchema';

export const OraclevmServerInterface = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_server_interface',
  columns: {
    network_received: {},
    network_transmitted: {},
  },
  tmpColumns: { avg: [0, 7] },
});
