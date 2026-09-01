import { createSchema } from '../CustomSchema';

export const PowerPool = createSchema({
  schema: 'metrics',
  name: 'metrics_power_resourcegroup',
  columns: {
    utilizedProcUnits: { automaticMax: true },
    availableProcUnits: {},
    configuredProcUnits: {},
    borrowedProcUnits: {},
    assignedProcUnits: {},
    utilizedProcUnitsPercent: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 5] },
});
