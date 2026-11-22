import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OraclezfsFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclezfs_fcport',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
