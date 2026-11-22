import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Generic-schema entity (createSchema); MetricsTableService creates the
// hypertable and continuous aggregates on startup. One row per collector flush
// per exporter (item_id netflow_exp_<ip>_totals). Period totals for the
// Throughput/Flow Count tabs: SUM rolls up correctly 5m -> 1h -> 6h -> 1d.
// The Bandwidth rate ('avg') lives in netflowBandwidth.entity.ts, since
// continuous aggregates can't get columns added later.
export const NetflowTotals = createSchema({
  schema: 'metrics',
  name: 'metrics_netflow_totals',
  override: defaultLANDefinition, // = min5MinDefinition, matches the collector's 5-minute flush cadence
  columns: {
    bytes: { metricType: 'sum' },
    packets: { metricType: 'sum' },
    flows: { metricType: 'sum' },
    // per-flush rate (flows/s, collector divides by the flush interval) — 'avg', so wider windows average it
    flows_per_sec: { metricType: 'avg' },
  },
});
