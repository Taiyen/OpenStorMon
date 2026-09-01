import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_drive',
  override: defaultStorageDefinition,
  columns: {
    cpu_busy: {},
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    capacity_total: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
