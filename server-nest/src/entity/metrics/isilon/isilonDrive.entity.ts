import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IsilonDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_isilon_drive',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    read: {},
    write: {},
    capacity_used: {},
    resp_t: {},
    cpu_busy: {},
  },
  tmpColumns: { avg: [0, 7] },
});
