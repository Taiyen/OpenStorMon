import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreHostGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_host_group',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
