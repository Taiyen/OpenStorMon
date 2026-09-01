import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * VeeamBR Object Storage (Cloud) Repository metrics
 */
export const VeeamBRObjectStorage = createSchema({
  schema: 'metrics',
  name: 'metrics_veeambr_objectstorage',
  override: defaultBackupDefinition,
  columns: {
    // Capacity metrics
    capacity_total: { type: 'float8' },
    capacity_used: { type: 'float8' },
    capacity_free: { type: 'float8' },
    capacity_used_percent: { type: 'float8' },
  },
  // Reserved
  tmpColumns: { avg: [0, 4] },
});
