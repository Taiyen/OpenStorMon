import { createSchema } from '../CustomSchema';

export const PowerGenericvirtual = createSchema({
  schema: 'metrics',
  name: 'metrics_power_genericvirtual',
  columns: {
    readBytes: {},
    writeBytes: {},
    numOfReads: {},
    numOfWrites: {},
  },
  tmpColumns: { avg: [0, 7] },
});
