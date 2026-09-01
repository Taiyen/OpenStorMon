import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const StoreonceDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_storeonce_drive',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
