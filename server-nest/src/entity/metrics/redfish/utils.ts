import { createSchema, defaultServerSPDefinition } from '../CustomSchema';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";

export function getTemperatureSchema(hw_type: string) {
  return createSchema({
    schema: 'metrics',
    name: `metrics_${hw_type}_temperature`,
    override: hw_type === HwTypeKey.DELLOME ? {...defaultServerSPDefinition,  withoutMinValues: true } : defaultServerSPDefinition,
    columns: {
      reading_celsius: {},
    },
    tmpColumns: { avg: [0, 9] },
  });
}

export function getChassisSchema(hw_type: string) {
  return createSchema({
    schema: 'metrics',
    name: `metrics_${hw_type}_chassis`,
    override: hw_type === HwTypeKey.DELLOME ? {...defaultServerSPDefinition, withoutMinValues: true } : defaultServerSPDefinition,
    columns: {
      average_consumed_watts: {},
      max_consumed_watts: {},
      min_consumed_watts: {},
      cpu: {},
      io: {},
      mem: {},
      sys: {},
    },
    tmpColumns: { avg: [4, 9] },
  });
}

export function getPowerSupplySchema(hw_type: string) {
  return createSchema({
    schema: 'metrics',
    name: `metrics_${hw_type}_powersupply`,
    override: hw_type === HwTypeKey.DELLOME ? {...defaultServerSPDefinition, withoutMinValues: true } : defaultServerSPDefinition,
    columns: {
      average_power_output_watts: {},
      max_power_output_watts: {},
    },
    tmpColumns: { avg: [1, 9] },
  });
}
