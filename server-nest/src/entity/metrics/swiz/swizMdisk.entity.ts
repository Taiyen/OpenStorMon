import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizMdisk = createSchema({
  schema: 'metrics',
  name: 'metrics_swiz_mdisk',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [4, 7] },
});
