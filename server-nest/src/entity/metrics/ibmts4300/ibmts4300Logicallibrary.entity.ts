import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const ibmts4300LogicalLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4300_logicallibrary',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_compressed_total: {},
    drives_total: {},
    drives_with_cartridge: {},
  },
  tmpColumns: { avg: [0, 9] },
});
