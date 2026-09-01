import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IbmcossDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmcoss_drive',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
