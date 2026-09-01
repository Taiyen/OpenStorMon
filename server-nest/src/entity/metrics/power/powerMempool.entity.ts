import { createSchema } from '../CustomSchema';

export const PowerMempool = createSchema({
  schema: 'metrics',
  name: 'metrics_power_mempool',
  columns: {
    configuredProcUnits: {},
    borrowedProcUnits: {},
    assignedProcUnits: {},
    utilizedProcUnits: {},
    availableProcUnits: {},
  },
  tmpColumns: { avg: [0, 7] },
});
