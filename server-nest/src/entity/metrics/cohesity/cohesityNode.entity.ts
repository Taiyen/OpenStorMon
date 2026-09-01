import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CohesityNode = createSchema({
  schema: 'metrics',
  name: 'metrics_cohesity_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
    memory_used_percent: {},
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    write: {},
    read: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
