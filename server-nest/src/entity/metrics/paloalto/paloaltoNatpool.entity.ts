import { createSchema, defaultLANDefinition } from "../CustomSchema";

export const PaloAltoNatpool = createSchema({
  schema: "metrics", name: "metrics_paloalto_natpool", override: defaultLANDefinition,
  columns: { nat_used: { type: "float8" }, nat_available: { type: "float8" }, nat_total: { type: "float8" }, nat_used_percent: {} },
  tmpColumns: { avg: [0, 9] },
});
