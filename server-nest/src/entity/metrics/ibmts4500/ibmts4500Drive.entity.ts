import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const Ibmts4500Drive = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4500_drive',
  override: defaultTapeDefinition,
  columns: {
    drive_cartridge_name: { type: 'varchar', metricType: 'max' },
    drive_operation: {},
    drive_has_cartridge: {},
    utilization_percent: {},
    mounts: { automaticMax: true },
    cleans: { automaticMax: true },
    data_rate: { automaticMax: true },
    compressed_data_write: { automaticMax: true },
    read: { automaticMax: true },
    write: { automaticMax: true },
    read_error: { automaticMax: true },
    write_error: { automaticMax: true },
    uncorected_error: { automaticMax: true },
    compression_ratio: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 9] },
});
