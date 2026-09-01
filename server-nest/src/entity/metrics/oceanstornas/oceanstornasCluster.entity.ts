import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstornasNode = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstornas_cluster',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    cpu_system: {},
    cache_usage_percent: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
    fs_read: {},
    fs_write: {},
    fs_data_rate: {},
  },
  tmpColumns: { avg: [0, 10] },
});
