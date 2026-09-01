import { createSchema } from '../CustomSchema';

export const SolarisNetCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_netcdom',
  columns: {
    ipacket: {},
    opacket: {},
    read_bytes: {},
    write_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
