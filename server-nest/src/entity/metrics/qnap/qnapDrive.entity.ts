import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_drive',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    io_rate: {},
    resp_t: {},
  },
  tmpColumns: { avg: [0, 7] },
});
