import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologyPort = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_port',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 7] },
});
