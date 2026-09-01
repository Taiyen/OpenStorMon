import { createSchema } from '../CustomSchema';

export const PowerSharedstoragepool = createSchema({
  schema: 'metrics',
  name: 'metrics_power_sharedstoragepool',
  columns: {
    readBytes: {},
    writeBytes: {},
    numOfReads: {},
    numOfWrites: {},
    usedSpace: {},
    totalSpace: {},
  },
  tmpColumns: { avg: [2, 7] },
});
