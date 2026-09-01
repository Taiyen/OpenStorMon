import { createSchema } from '../CustomSchema';

export const PowerVm = createSchema({
  schema: 'metrics',
  name: 'metrics_power_vm',
  columns: {
    logicalMem: {},
    backedPhysicalMem: {},
    maxVirtualProcessors: {},
    currentVirtualProcessors: {},
    entitledProcUnits: {},
    idleProcUnits: {},
    cpu_physical_cores: { automaticMax: true },
    maxProcUnits: {},
    entitledProcUnitsPercent: {},
    cpu_physical_percent: { automaticMax: true },
    assignedMem: {},
    utilizedMem: {},
    virtualPersistentMem: {},
    cpu_utilization_cores: { automaticMax: true },
    cpu_utilization_percent: { automaticMax: true },
  },
  tmpColumns: { avg: [0, 15] },
});
