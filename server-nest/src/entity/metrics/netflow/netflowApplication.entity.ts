import { createSchema, defaultLANDefinition } from '../CustomSchema';

// See netflowTotals.entity.ts for the generic-schema/continuous-aggregate
// rationale. One row per collector flush per fixed application bucket —
// item_id is one of the KNOWN_APPLICATIONS ids or FALLBACK_APP_IDS
// (netflow-collector/main.ts), not per-exporter and not one row per
// distinct observed port (that would be unbounded — see
// netflow-collector/main.ts's classifyApplication()).
export const NetflowApplication = createSchema({
  schema: 'metrics',
  name: 'metrics_netflow_application',
  override: defaultLANDefinition,
  columns: {
    bytes: { metricType: 'sum' },
    packets: { metricType: 'sum' },
    flows: { metricType: 'sum' },
    // per-flush rate (bits/s, collector divides by the flush interval) — 'avg', so wider windows average it
    bits_per_sec: { metricType: 'avg' },
    packets_per_sec: { metricType: 'avg' },
  },
});
