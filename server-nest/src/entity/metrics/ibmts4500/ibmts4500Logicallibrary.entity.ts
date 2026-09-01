import { createSchema, defaultTapeDefinition } from '../CustomSchema';

export const Ibmts4500LogicalLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmts4500_logicallibrary',
  override: defaultTapeDefinition,
  columns: {
    capacity_total: {},
    capacity_compressed_total: {},
    drives_total: {},
    drives_with_cartridge: {},
  },
  tmpColumns: { avg: [0, 9] },
});
