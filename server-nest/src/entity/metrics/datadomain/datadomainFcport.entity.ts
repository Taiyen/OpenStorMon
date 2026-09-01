import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainFcport = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_fcport',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 15] },
});
