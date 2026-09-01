import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainFs = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_fs',
  override: defaultStorageDefinition,
  columns: {
    read_ops: {},
    write_ops: {},
    ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
