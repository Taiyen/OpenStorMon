import { createSchema } from '../CustomSchema';

export const PowerFiber = createSchema({
  schema: 'metrics',
  name: 'metrics_power_fiber',
  columns: {
    readBytes: {},
    writeBytes: {},
    numOfReads: {},
    numOfWrites: {},
  },
  tmpColumns: { avg: [0, 7] },
});
