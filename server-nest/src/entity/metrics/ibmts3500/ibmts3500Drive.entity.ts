import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const Ibmts3500Drive = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts3500_drive',
  override: defaultTapeDefinition,
  columns: {
    drive_cartridge_name: { type: 'varchar', metricType: 'max' },
    drive_operation: {},
    drive_has_cartridge: {},
  },
  tmpColumns: { avg: [0, 13] },
});
