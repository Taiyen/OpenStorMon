import { createSchema } from '../CustomSchema';

export const SolarisNetLdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_netldom',
  columns: {
    ipacket: {},
    opacket: {},
    read_bytes: {},
    write_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
