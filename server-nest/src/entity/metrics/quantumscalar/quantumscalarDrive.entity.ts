import { createSchema, defaultTapeDefinition } from '../CustomSchema';

// Quantum Scalar Drive
export const QuantumscalarDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_quantumscalar_drive',
  override: defaultTapeDefinition,
  columns: {
    drive_cartridge_name: { type: 'varchar', metricType: 'max' },
    drive_has_cartridge: {},
    drive_operation: {},
    data_rate: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    mounts: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
