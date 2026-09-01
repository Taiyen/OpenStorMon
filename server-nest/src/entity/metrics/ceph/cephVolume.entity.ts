import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CephVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_ceph_volume',
  override: defaultStorageDefinition,
  columns: {
    block_size: {},
    block_size_r: {},
    block_size_w: {},
    data_rate: {},
    io_rate: {},
    read: {},
    read_io: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    write: {},
    write_io: {},
  },
  tmpColumns: { avg: [0, 11] },
});
