import { createSchema, defaultLANDefinition } from '../CustomSchema';

// See netflowTotals.entity.ts for the generic-schema/continuous-aggregate
// rationale. One row per collector flush per fixed protocol group — item_id
// is one of the 4 constants in PROTOCOL_GROUP_IDS (netflow-collector/main.ts),
// not per-exporter.
export const NetflowProtocolGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_netflow_protocol',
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
