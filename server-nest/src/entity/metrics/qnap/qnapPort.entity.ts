import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapPort = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_port',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
