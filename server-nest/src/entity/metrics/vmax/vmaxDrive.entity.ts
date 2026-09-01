import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_drive',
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
    cpu_busy: {},
  },
  tmpColumns: { avg: [0, 7] },
});
