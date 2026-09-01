import { createSchema, defaultLANDefinition } from '../CustomSchema';

export const FortigateManagedap = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_managedap',
  override: defaultLANDefinition,
  columns: {
    cpu_usage: {},
    memory_free: { type: 'float8' },
    memory_used_percent: { type: 'float8' },
    radio_data_in: { type: 'float8' },
    radio_data_out: { type: 'float8' },
    radio_retries_out: {},
    radio_discards_out: {},
  },
  tmpColumns: { avg: [0, 9] },
});
