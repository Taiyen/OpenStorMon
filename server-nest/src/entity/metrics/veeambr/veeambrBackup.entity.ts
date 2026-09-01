import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * VeeamBR Backup metrics
 * Tracks backup statistics (restore points, VM count)
 */
export const VeeamBRBackup = createSchema({
  schema: 'metrics',
  name: 'metrics_veeambr_backup',
  override: defaultBackupDefinition,
  columns: {
    // Backup metrics
    vm_count: {},
    restore_points_count: {},
  },
  tmpColumns: { avg: [0, 9] },
});
