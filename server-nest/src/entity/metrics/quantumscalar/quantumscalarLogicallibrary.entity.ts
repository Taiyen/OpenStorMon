import { createSchema, defaultTapeDefinition } from '../CustomSchema';

// Quantum Scalar Logical Library
export const QuantumscalarLogicalLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_quantumscalar_logicallibrary',
  override: defaultTapeDefinition,
  columns: {
    // Basic capacity metrics
    capacity_total: {},
    capacity_compressed_total: {},
    drives_total: {},
    drives_with_cartridge: {},
    // Reserved for future metrics
  },
  tmpColumns: { avg: [0, 9] },
});
