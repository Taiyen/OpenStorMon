import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologyVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_volume',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_used_percent: { nullable: false },
  },
  tmpColumns: { avg: [0, 7] },
});
