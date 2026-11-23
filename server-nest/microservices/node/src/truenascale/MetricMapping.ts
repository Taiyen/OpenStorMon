/**
 * Mapping of TrueNAS netdata reporting graphs -> XorMon subsystem + metric names.
 *
 * Ported from the legacy Perl MS (`listOfMetricsVer250` in Truenas.pm), which
 * targets the same netdata reporting backend the WS API exposes via
 * `reporting.netdata_get_data`. The response shape is identical to the old REST
 * `/reporting/get_data`: values are read from `aggregations.mean[<legendColumn>]`.
 *
 * `legendKey` is the column name inside the graph `legend` / `aggregations.mean`.
 */
export interface MetricMap {
  subsystem: string;
  /** map of netdata legend column -> XorMon metric name */
  metrics: Record<string, string>;
}

export const REPORTING_METRIC_MAP: Record<string, MetricMap> = {
  cpu: { subsystem: 'cpu', metrics: { cpu: 'cpu_system' } },
  disk: { subsystem: 'drive', metrics: { reads: 'read', writes: 'write' } },
  interface: { subsystem: 'port', metrics: { received: 'read', sent: 'write' } },
  memory: { subsystem: 'memory', metrics: { available: 'memory_free' } },
  arcsize: { subsystem: 'cache', metrics: { size: 'cache_size' } },
};

/** netdata graphs to request. Omitted on purpose:
 *  - 'disk' → per-disk/pool I/O comes from ZFS topology counters.
 *  - 'cpu'  → the netdata graph gives per-core busy % only (no user/nice/system/interrupt split);
 *             the collector reads /proc/stat for the full breakdown (falls back to this graph).
 *  ARC hit/miss/ratio + L2ARC aren't in the netdata reporting API (only `arcsize` is) — the
 *  collector reads /proc/spl/kstat/zfs/arcstats for those instead. */
export const BASE_REPORTING_GRAPHS = ['arcsize'] as const;
/** Fallback CPU graph (per-core busy %) when /proc/stat can't be read. */
export const CPU_REPORTING_GRAPH = 'cpu';
/** Fallback NIC graph (rx/tx bytes only, no packets/errors) when /proc/net/dev can't be read. */
export const INTERFACE_REPORTING_GRAPH = 'interface';
/** Fallback memory graph (free/available only) when /proc/meminfo can't be read. */
export const MEMORY_REPORTING_GRAPH = 'memory';

/** reporting_query key was renamed to `query` in TrueNAS 25.04 (older SCALE uses `reporting_query`). */
export const REPORTING_QUERY_KEY_MIN_VERSION = 2504;
