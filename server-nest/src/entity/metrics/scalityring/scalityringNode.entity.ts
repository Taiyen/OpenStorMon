import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const ScalityringNode = createSchema({
  schema: 'metrics',
  name: 'metrics_scalityring_node',
  override: defaultStorageDefinition,
  columns: {
    read_ops: {},
    write_ops: {},
    ops_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    read_error: {},
    write_error: {},
    error_rate: {},
    rebuild_scanned: {},
    rebuild: {},
    repair_scanned: {},
    repaired: {},
    balance_scanned: {},
    balanced: {},
    purge_scanned: {},
  },
  tmpColumns: { avg: [0, 10] },
});
