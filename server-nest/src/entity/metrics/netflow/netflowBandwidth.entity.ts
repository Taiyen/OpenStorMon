import { createSchema, defaultLANDefinition } from '../CustomSchema';

// Bandwidth (bits/s, packets/s) for the Bandwidth tab. Separate table with
// 'avg' rollups: the collector already divides by the flush interval, and
// wider windows must average the rate, not sum it. One row per collector
// flush per exporter (item_id netflow_exp_<ip>_bandwidth).
export const NetflowBandwidth = createSchema({
  schema: 'metrics',
  name: 'metrics_netflow_bandwidth',
  override: defaultLANDefinition, // = min5MinDefinition, matches the collector's 5-minute flush cadence
  columns: {
    bits_per_sec: { metricType: 'avg' },
    packets_per_sec: { metricType: 'avg' },
  },
});
