import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const ScalityringVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_scalityring_volume',
  override: defaultStorageDefinition,
  columns: {
    read_ops: {},
    write_ops: {},
    ops_rate: {},
    other_ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    other_resp_t: {},
    error_rate: {},
  },
  tmpColumns: { avg: [0, 10] },
});
