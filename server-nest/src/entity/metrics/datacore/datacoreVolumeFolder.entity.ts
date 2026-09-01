import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatacoreVolumeFolder = createSchema({
  schema: 'metrics',
  name: 'metrics_datacore_volume_folder',
  override: defaultStorageDefinition,
  columns: {
    read_io: {},
    write_io: {},
    io_rate: {},
    read: {},
    write: {},
    data_rate: {},
    r_cache_hit: {},
    w_cache_hit: {},
  },
  tmpColumns: { avg: [0, 7] },
});
