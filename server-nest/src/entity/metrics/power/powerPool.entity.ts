import { createSchema } from '../CustomSchema';

export const PowerPool = createSchema({
  schema: 'metrics',
  name: 'metrics_power_pool',
  columns: {
    mappedIOMemToLpars: {},
    totalMem: {},
    totalIOMem: {},
    assignedMemToLpars: {},
    assignedMemToSysFirmware: {},
    configuredProcUnits: {},
    borrowedProcUnits: {},
    assignedProcUnits: {},
    utilizedProcUnits: { automaticMax: true },
    availableProcUnits: {},
    totalUtilizedProcUnitsPercent: { automaticMax: true },
    reservedProcessingUnits: {},
    maximumProcessingUnits: {},
  },
  tmpColumns: { avg: [0, 5] },
});
