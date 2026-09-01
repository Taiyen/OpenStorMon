import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const Ibmts3500Device = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts3500_device',
  override: defaultTapeDefinition,
  columns: {
    drives_total: {},
    drives_with_cartridge: {},
  },
  tmpColumns: { avg: [0, 9] },
});
