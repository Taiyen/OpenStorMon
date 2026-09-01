import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Per-sensor metrics. Each FortiGate sensor (temperature / fan / voltage)
// becomes one ObjectItem. The three value columns are mutually exclusive --
// only the column matching `sensor.type` is filled per fetch, others stay null.
export const FortigateSensor = createSchema({
  schema: 'metrics',
  name: 'metrics_fortigate_sensor',
  override: defaultLANDefinition,
  columns: {
    temperature: {},
    fan_speed: {},
    voltage: {},
  },
  tmpColumns: { avg: [0, 9] },
});
