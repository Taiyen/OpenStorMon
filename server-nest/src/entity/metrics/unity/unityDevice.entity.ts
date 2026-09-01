import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const unityDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_unity_device',
  override: defaultStorageDefinition,
  columns: {
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    capacity_total: {},
    write_io: { automaticMax: true },
    read_io: { automaticMax: true },
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    data_rate: { automaticMax: true },
    resp_t: { automaticMax: true },
    capacity_oversubscr: {},
    capacity_oversubscr_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
