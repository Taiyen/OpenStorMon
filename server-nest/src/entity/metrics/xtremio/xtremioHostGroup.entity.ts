import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XtremioHostGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_xtremio_host_group',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
