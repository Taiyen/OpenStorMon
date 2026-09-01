import { createSchema } from '../CustomSchema';

export const SolarisVnetCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_vnetcdom',
  columns: {
    ipacket: {},
    opacket: {},
    read_bytes: {},
    write_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
