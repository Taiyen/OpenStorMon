import { createSchema } from '../CustomSchema';

export const SolarisVnetLdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_vnetldom',
  columns: {
    ipacket: {},
    opacket: {},
    read_bytes: {},
    write_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
