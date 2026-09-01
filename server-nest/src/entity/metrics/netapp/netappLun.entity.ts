import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const NetappLun = createSchema({
  schema: 'metrics',
  name: 'metrics_netapp_lun',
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
    capacity_used: {},
    capacity_free: {},
  },
  tmpColumns: { avg: [0, 7] },
});
