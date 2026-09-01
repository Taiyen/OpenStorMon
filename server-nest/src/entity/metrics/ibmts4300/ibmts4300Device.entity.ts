import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const ibmts4300Device = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4300_device',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_compressed_total: {},
    drives_total: {},
    drives_with_cartridge: {},
  },
  tmpColumns: { avg: [0, 9] },
});
