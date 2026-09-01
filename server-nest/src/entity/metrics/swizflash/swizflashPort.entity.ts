import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SwizflashPort = createSchema({
  schema: 'metrics',
  name: 'metrics_swizflash_port',
  override: defaultStorageDefinition,
  columns: {
    io_rate: {},
    read_io: {},
    write_io: {},
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    crc: {},
    b2b: {},
    sfp_power_tx: {},
    sfp_power_rx: {},
  },
  tmpColumns: { avg: [2, 15] },
});
