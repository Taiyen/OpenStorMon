import { createSchema } from '../CustomSchema';

export const PowerGenericphysical = createSchema({
  schema: 'metrics',
  name: 'metrics_power_genericphysical',
  columns: {
    readBytes: {},
    writeBytes: {},
    numOfReads: {},
    numOfWrites: {},
  },
  tmpColumns: { avg: [0, 7] },
});
