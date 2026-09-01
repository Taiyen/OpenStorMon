import { createSchema, defaultTapeDefinition } from '../CustomSchema';

// Quantum Scalar Device
export const QuantumscalarDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_quantumscalar_device',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_compressed_total: {},
    drives_total: {},
    drives_with_cartridge: {},
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    mounts: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
