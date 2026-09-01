import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const EcsDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_ecs_device',
  override: defaultStorageDefinition,
  columns: {
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    resp_t_r: { automaticMax: true },
    resp_t_w: { automaticMax: true },
    resp_t: { automaticMax: true },
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
