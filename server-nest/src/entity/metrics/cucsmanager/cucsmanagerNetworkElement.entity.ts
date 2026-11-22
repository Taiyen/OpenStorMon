import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGERNetworkElement = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_networkelement`,
  override: defaultServerSPDefinition,
  columns: {
    load: {}, // CPU utilization - sysstats
    memAvailable: {}, // MB - sysstats
    memCached: {}, // MB - sysstats
  },
  tmpColumns: { avg: [0, 9] },
});