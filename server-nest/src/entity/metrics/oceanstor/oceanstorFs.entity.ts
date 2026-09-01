import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const OceanstorFs = createSchema({
  schema: 'metrics',
  name: 'metrics_oceanstor_fs',
  override: defaultStorageDefinition,
  columns: {
    read_ops: {},
    write_ops: {},
    ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    capacity_total: {},
    capacity_used: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 7] },
});
