import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const CohesityDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_cohesity_drive',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    write: {},
    read: {},
    resp_t: {},
    resp_t_r: {},
    resp_t_w: {},
    utilization: {},
  },
  tmpColumns: { avg: [0, 7] },
});
