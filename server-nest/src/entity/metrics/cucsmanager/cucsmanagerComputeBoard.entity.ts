import { createSchema, defaultServerSPDefinition } from '../CustomSchema';

export const CUCSMANAGERComputeBoard = createSchema({
  schema: 'metrics',
  name: `metrics_cucsmanager_computeboard`,
  override: defaultServerSPDefinition,
  columns: {
    consumedPower: {}, // watts - power-stats
    inputCurrent: {}, // ampers - power-stats
    inputVoltage: {}, // volts - power-stats
    fmTempSenIo: {}, // celsius - temp-stats
    fmTempSenRear: {}, // celsius - temp-stats
    fmTempSenRearL: {}, // celsius - temp-stats
    fmTempSenRearR: {}, // celsius - temp-stats
  },
  tmpColumns: {
    avg: [0, 9],
    max: [10, 13],
  },
});