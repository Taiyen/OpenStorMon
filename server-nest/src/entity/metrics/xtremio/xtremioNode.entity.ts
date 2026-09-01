import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const XtremioNode = createSchema({
  schema: 'metrics',
  name: 'metrics_xtremio_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_system: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
