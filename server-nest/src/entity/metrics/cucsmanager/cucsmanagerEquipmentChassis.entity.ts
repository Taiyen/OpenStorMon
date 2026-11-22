import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGEREquipmentChassis = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_equipmentchassis`,
  override: defaultServerSPDefinition,
  columns: {
    inputPower: {}, // watts
    outputPower: {}, // watts
  },
  tmpColumns: { avg: [0, 9] },
});