import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const VmaxRdfport = createSchema({
  schema: 'metrics',
  name: 'metrics_vmax_rdfport',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    cpu_busy: {},
  },
  tmpColumns: { avg: [0, 15] },
});
