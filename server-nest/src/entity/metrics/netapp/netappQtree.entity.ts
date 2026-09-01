import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NetappQtree = createSchema({
  schema: 'metrics',
  name: 'metrics_netapp_qtree',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    capacity_total: {},
    capacity_used: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 3] },
});
