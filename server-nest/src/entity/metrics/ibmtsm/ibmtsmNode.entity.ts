import { createSchema, defaultBackupDefinition } from '../CustomSchema';

export const IbmtsmNode = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmtsm_node',
  override: { ...defaultBackupDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    utilization_percent: {},
    files_count: {},
    schedule_missed: {},
    schedule_errored: {},
    backup_capacity_total: {},
    archive_capacity_total: {},
    admin_schedule_errored: {},
    vms_errored: {},
  },
  tmpColumns: { avg: [2, 15] },
});
