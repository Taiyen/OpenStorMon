import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologyPool = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_pool',
  override: defaultStorageDefinition,
  columns: {
    read_io: { automaticMax: true },
    write_io: { automaticMax: true },
    io_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    capacity_total: { nullable: false },
    capacity_used: { nullable: false },
    capacity_free: { nullable: false },
    capacity_used_percent: { nullable: false },
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
