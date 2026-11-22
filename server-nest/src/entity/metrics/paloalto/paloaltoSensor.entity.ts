import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoSensor = createSchema({
  schema: "metrics", name: "metrics_paloalto_sensor", override: defaultLANDefinition,
  columns: {
    temperature: {},
    fan_speed: {},
    voltage: {},
  },
  tmpColumns: { avg: [0, 9] },
});
