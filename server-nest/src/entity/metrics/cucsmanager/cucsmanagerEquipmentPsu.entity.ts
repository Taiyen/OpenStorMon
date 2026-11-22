import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGEREquipmentPsu = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_equipmentpsu`,
  override: defaultServerSPDefinition,
  columns: {
    ambientTemp: {}, // celsius
    input210v: {}, // volts
    inputPower: {}, // watts
    output12v: {}, // volts
    output3v3: {}, // volts
    outputCurrent: {}, // ampers
    outputPower: {}, // watts
    psuTemp1: {}, // celsius
    psuTemp2: {}, // celsius
  },
  tmpColumns: {
    avg: [0, 9],
    max: [10, 12],
  },
});