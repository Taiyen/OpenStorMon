import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const CyberneticsvtlDrive = createSchema({
  schema: 'metrics',
  name: 'metrics_cyberneticsvtl_drive',
  override: defaultTapeDefinition,
  columns: {
    drive_cartridge_name: { type: 'varchar', metricType: 'max' },
    drive_has_cartridge: {},
    drive_operation: {},
    read: { automaticMax: true },
    write: { automaticMax: true },
    data_rate: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
