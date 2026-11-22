import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGERComputeBlade = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_computeblade`,
  override: defaultServerSPDefinition,
  columns: {
    load: {}, // percent - cpu-rt
  },
  tmpColumns: { avg: [0, 9] },
});