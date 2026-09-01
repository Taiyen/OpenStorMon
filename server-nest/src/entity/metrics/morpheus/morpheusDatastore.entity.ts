import { createSchema, min5MinDefinition } from '../CustomSchema';

const def8 = { type: 'float8' as const };

export const MorpheusDatastore = createSchema({
  schema: 'metrics',
  name: 'metrics_morpheus_datastore',
  override: min5MinDefinition,
  columns: {
    capacity_total: def8,
    capacity_free: def8,
    capacity_used: def8,
    // Derived from capacity_used / capacity_total * 100, clamped to [0,100] by processor.
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 9] },
});
