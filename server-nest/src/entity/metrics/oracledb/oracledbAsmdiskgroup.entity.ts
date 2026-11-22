import { createSchema, defaultDatabaseDefinition } from '../CustomSchema';

export const OracledbAsmdiskgroup = createSchema({
  schema: 'metrics',
  name: 'metrics_oracledb_asmdiskgroup',
  override: { ...defaultDatabaseDefinition, withoutMinValues: true },
  columns: {
    capacity_total: {},
    capacity_free: {},
    capacity_used: {},
    capacity_percent: {},
    usable_file: {},
    required_mirror_free: {},
    offline_disks: {},
  },
  tmpColumns: { avg: [0, 7] },
});
