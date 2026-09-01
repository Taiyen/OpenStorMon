import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DothillDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_dothill_drive',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    resp_t: {},
    capacity_total: {},
    block_size: {},
    block_size_r: {},
    block_size_w: {},
  },
  tmpColumns: { avg: [0, 7] },
});
