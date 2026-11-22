import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGERProcessorUnit = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_processorunit`,
  override: defaultServerSPDefinition,
  columns: {
    inputCurrent: {}, // ampers (1000.99 === N/A) env-stats
    temperature: {}, // celsius env-stats
  },
  tmpColumns: {
    avg: [0, 9],
    max: [10, 10],
  },
});