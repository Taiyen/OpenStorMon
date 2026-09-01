import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const Ibmts4500Device = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4500_device',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_compressed_total: {},
    compressed_data_write: { automaticMax: true },
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    mounts: { automaticMax: true },
    imports: { automaticMax: true },
    exports: { automaticMax: true },
    moves: { automaticMax: true },
    compression_ratio: { automaticMax: true },
    drives_total: {},
    drives_with_cartridge: {},
  },
  tmpColumns: { avg: [0, 9] },
});
