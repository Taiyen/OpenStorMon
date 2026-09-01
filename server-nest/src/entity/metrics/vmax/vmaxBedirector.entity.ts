import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxBedirector = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_bedirector',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: {},
    read: {},
    write: {},
    cpu_busy: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
