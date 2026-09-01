import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * VeeamBR Scale-Out Repository metrics
 */
export const VeeamBRScaleOutRepository = createSchema({
  schema: 'metrics',
  name: 'metrics_veeambr_scaleoutrepository',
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
