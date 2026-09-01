import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const ibmts4300Drive = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4300_drive',
  override: defaultTapeDefinition,
  columns: {
    drive_cartridge_name: { type: 'varchar', metricType: 'max' },
    drive_operation: {},
    drive_has_cartridge: {},
    utilization_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
