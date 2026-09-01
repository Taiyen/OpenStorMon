import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxRdfdirector = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_rdfdirector',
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
