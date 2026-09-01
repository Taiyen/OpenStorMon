import { createSchema, min5MinDefinition } from '../CustomSchema';

const def8 = { type: 'float8' as const };

export const MorpheusVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_morpheus_volume',
  override: min5MinDefinition,
  columns: {
    capacity_used: def8,
    capacity_total: def8,
  },
  tmpColumns: { avg: [0, 9] },
});
