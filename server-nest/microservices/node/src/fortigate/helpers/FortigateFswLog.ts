/**
 * FortiSwitch (FSW) debug log formatters.
 *
 * A module of pure functions (NOT a stateful class): the collector already
 * holds the switches, the port-stats alias index, the health map and the api
 * handler, so these helpers just take that already-computed data and return a
 * single redacted log string. The collector passes the result to
 * `logger.debug(line, level)`; nothing here logs by itself.
 *
 * Redaction (hard rule for every function): only counts, the operation id, the
 * relative path, the HTTP code, elapsed ms and boolean-ish flags. NEVER a
 * serial, switch-id, name, IP, token, port name or counter value. This keeps a
 * `debug=1` capture safe to share with a customer.
 */
import type { FortigateLastResult } from '../FortigateApiHandler';
import type { FortigateManagedSwitch } from '../Types';

const PREFIX = '[FGT:FSW]';

export interface FetchExtra {
  /** 'light' | 'heavy' | 'unknown' (from variantLabel). */
  variant?: string;
  switches?: number;
  ports?: number;
  rows?: number;
  inlineCounters?: number;
}

export interface PortStatsMergeSummary {
  /** Switches that ended up with at least one rx/tx counter. */
  enriched: number;
  totalSwitches: number;
  portsWithRxBytes: number;
  totalPorts: number;
}

export interface HealthMergeSummary {
  matched: number;
  totalSwitches: number;
  cpuOk: number;
  memOk: number;
  healthKeys: number;
  /** How many switches would match the health map via each key (no values). */
  bySerial: number;
  bySwitchId: number;
  byName: number;
}

export interface OutcomeInput {
  portStats: PortStatsMergeSummary;
  health: HealthMergeSummary;
  portStatsHttp?: number;
  healthHttp?: number;
  /** Whether a previous counter snapshot exists (rate needs a baseline). */
  hasCounterBaseline: boolean;
}

function is2xx(code: number | undefined): boolean {
  return code != null && code >= 200 && code < 300;
}

/** `light` if the URL is the cheap status variant, `heavy` if it carries the
 *  legacy `port_stats=true` query, `unknown` if no path was resolved. */
export function variantLabel(path: string | undefined): string {
  if (!path) return 'unknown';
  return path.includes('port_stats=true') ? 'heavy' : 'light';
}

/** `[FGT:FSW] fetch managedSwitches OK http=200 380ms variant=light switches=12 ports=469` */
export function formatFetchLine(
  op: string,
  res: FortigateLastResult | undefined,
  extra: FetchExtra = {},
): string {
  const parts: string[] = [
    PREFIX,
    'fetch',
    op,
    is2xx(res?.httpCode) ? 'OK' : 'FAIL',
    `http=${res?.httpCode ?? 'none'}`,
    `${res?.elapsedMs ?? 0}ms`,
  ];
  if (extra.variant) parts.push(`variant=${extra.variant}`);
  if (extra.switches != null) parts.push(`switches=${extra.switches}`);
  if (extra.ports != null) parts.push(`ports=${extra.ports}`);
  if (extra.rows != null) parts.push(`rows=${extra.rows}`);
  if (extra.inlineCounters != null) parts.push(`inline_counters=${extra.inlineCounters}`);
  return parts.join(' ');
}

/** Count, per merged switch, whether it carries traffic counters. */
export function summarizePortStatsMerge(
  switches: FortigateManagedSwitch[],
): PortStatsMergeSummary {
  let enriched = 0;
  let portsWithRxBytes = 0;
  let totalPorts = 0;
  for (const sw of switches) {
    const ports = sw.ports ?? [];
    totalPorts += ports.length;
    const rx = ports.filter(p => p.rx_bytes != null || p.tx_bytes != null).length;
    portsWithRxBytes += rx;
    if (rx > 0) enriched++;
  }
  return { enriched, totalSwitches: switches.length, portsWithRxBytes, totalPorts };
}

/** `[FGT:FSW] merge port_stats enriched=12/12 ports_with_rx_bytes=469/469` */
export function formatPortStatsMerge(s: PortStatsMergeSummary): string {
  return `${PREFIX} merge port_stats enriched=${s.enriched}/${s.totalSwitches} ports_with_rx_bytes=${s.portsWithRxBytes}/${s.totalPorts}`;
}

/** Resolve a switch to its health entry by serial -> switch_id -> name. */
function lookupHealth(
  sw: FortigateManagedSwitch,
  healthByKey: Map<string, Partial<FortigateManagedSwitch>>,
): Partial<FortigateManagedSwitch> | undefined {
  for (const k of [sw.serial, sw.switch_id, sw.name]) {
    if (k) {
      const h = healthByKey.get(k);
      if (h) return h;
    }
  }
  return undefined;
}

/** Count health matches and, separately, how many switches each individual key
 *  (serial / switch-id / name) would match. `by_switchid=12 matched=0` tells
 *  you the merge needs a switch-id lookup without leaking any identifier. */
export function summarizeHealthMerge(
  switches: FortigateManagedSwitch[],
  healthByKey: Map<string, Partial<FortigateManagedSwitch>>,
): HealthMergeSummary {
  let matched = 0;
  let cpuOk = 0;
  let memOk = 0;
  let bySerial = 0;
  let bySwitchId = 0;
  let byName = 0;
  for (const sw of switches) {
    const h = lookupHealth(sw, healthByKey);
    if (h) {
      matched++;
      if (h.cpu_usage != null) cpuOk++;
      if (h.mem_usage != null) memOk++;
    }
    if (sw.serial && healthByKey.has(sw.serial)) bySerial++;
    if (sw.switch_id && healthByKey.has(sw.switch_id)) bySwitchId++;
    if (sw.name && healthByKey.has(sw.name)) byName++;
  }
  return {
    matched,
    totalSwitches: switches.length,
    cpuOk,
    memOk,
    healthKeys: healthByKey.size,
    bySerial,
    bySwitchId,
    byName,
  };
}

/** `[FGT:FSW] merge health matched=0/12 cpu_ok=0 mem_ok=0 health_keys=12 by_serial=0 by_switchid=12 by_name=0` */
export function formatHealthMerge(s: HealthMergeSummary): string {
  return (
    `${PREFIX} merge health matched=${s.matched}/${s.totalSwitches} ` +
    `cpu_ok=${s.cpuOk} mem_ok=${s.memOk} health_keys=${s.healthKeys} ` +
    `by_serial=${s.bySerial} by_switchid=${s.bySwitchId} by_name=${s.byName}`
  );
}

/** Derive a compact, shareable cause string from the merge summaries. */
export function deriveOutcomeReason(input: OutcomeInput): string {
  const trafficEmpty = input.portStats.portsWithRxBytes === 0;
  const cpuMemEmpty = input.health.cpuOk === 0 && input.health.memOk === 0;
  const reasons: string[] = [];

  if (input.portStatsHttp != null && !is2xx(input.portStatsHttp)) {
    reasons.push('port-stats-failed');
  } else if (trafficEmpty) {
    reasons.push('port-stats-merge-mismatch');
  } else if (!input.hasCounterBaseline) {
    reasons.push('first-fetch');
  }

  if (input.healthHttp != null && !is2xx(input.healthHttp)) {
    reasons.push('health-failed');
  } else if (cpuMemEmpty && input.health.matched === 0 && input.health.healthKeys > 0) {
    reasons.push('health-merge-mismatch');
  } else if (cpuMemEmpty && input.health.healthKeys === 0) {
    reasons.push('health-empty');
  }

  return reasons.length === 0 ? 'ok' : reasons.join('+');
}

/** `[FGT:FSW] outcome traffic_graphs=empty cpu_mem=empty counter_baseline=missing reason=...` */
export function formatOutcome(input: OutcomeInput): string {
  const trafficEmpty = input.portStats.portsWithRxBytes === 0;
  const cpuMemEmpty = input.health.cpuOk === 0 && input.health.memOk === 0;
  const baseline = input.hasCounterBaseline ? 'present' : 'missing';
  return (
    `${PREFIX} outcome traffic_graphs=${trafficEmpty ? 'empty' : 'ok'} ` +
    `cpu_mem=${cpuMemEmpty ? 'empty' : 'ok'} counter_baseline=${baseline} ` +
    `reason=${deriveOutcomeReason(input)}`
  );
}
