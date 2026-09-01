import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XtremioDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_xtremio_device',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    resp_t: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: {},
    virtual_capacity_total: {},
    capacity_oversubscr_percent: {},
    capacity_oversubscr: {},
  },
  tmpColumns: { avg: [0, 15] },
});
