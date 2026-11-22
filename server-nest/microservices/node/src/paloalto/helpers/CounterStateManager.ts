import type { ServiceLogger } from "../../ts-modules/ServiceLogger";
import type { PanOsCollectionIssue, PanOsCounterSnapshot } from "../Types";

export function counterSnapshotForSave(
  current: PanOsCounterSnapshot,
  previous: PanOsCounterSnapshot | undefined,
  issues: PanOsCollectionIssue[]
): PanOsCounterSnapshot {
  const counterSourceFailed = issues.some(issue =>
    issue.domain === "interfaceCounters" || issue.domain === "vpnTunnels" || issue.domain === "vpnIpsec" || issue.domain === "haControlLink"
      || issue.domain === "trafficHealth" || issue.domain === "routingPeers"
      || issue.domain === "bgpPeers" || issue.domain === "ospfPeers" || issue.domain === "policyStatistics"
  );
  return counterSourceFailed && previous ? previous : current;
}

export class CounterStateManager {
  private previous?: PanOsCounterSnapshot;
  private readonly values: PanOsCounterSnapshot["values"] = {};
  private readonly timestamps: NonNullable<PanOsCounterSnapshot["timestamps"]> = {};
  private readonly rates: NonNullable<PanOsCounterSnapshot["rates"]>;
  private readonly freshRates = new Set<string>();

  constructor(
    logger: ServiceLogger,
    private readonly timestamp: number,
    previous?: PanOsCounterSnapshot
  ) {
    this.rates = Object.fromEntries(
      Object.entries(previous?.rates || {}).map(([itemId, metrics]) => [itemId, { ...metrics }])
    );
    if (previous?.values && typeof previous.timestamp === "number") {
      this.previous = previous;
      const age = timestamp - previous.timestamp;
      if (age > 24 * 3600) {
        logger.debug(`Palo Alto counter baseline is ${Math.round(age / 3600)}h old`, 1);
      }
    }
  }

  rate(itemId: string, metric: string, current?: number, observedAt: number = this.timestamp): number | undefined {
    if (current === undefined || !Number.isFinite(current)) return undefined;
    if (!this.values[itemId]) this.values[itemId] = {};
    if (!this.timestamps[itemId]) this.timestamps[itemId] = {};
    this.values[itemId][metric] = current;
    this.timestamps[itemId][metric] = observedAt;

    const previousValue = this.previous?.values?.[itemId]?.[metric];
    const previousObservedAt = this.previous?.timestamps?.[itemId]?.[metric] ?? this.previous?.timestamp;
    const elapsed = previousObservedAt === undefined ? 0 : observedAt - previousObservedAt;
    if (previousValue === undefined || elapsed <= 0 || current < previousValue) return undefined;
    const value = (current - previousValue) / elapsed;
    if (!this.rates[itemId]) this.rates[itemId] = {};
    this.rates[itemId][metric] = value;
    this.freshRates.add(`${itemId}\u0000${metric}`);
    return value;
  }

  /** Counter increase since the previous run (events in the interval); undefined on the first run or a reset. */
  delta(itemId: string, metric: string, current?: number, observedAt: number = this.timestamp): number | undefined {
    if (current === undefined || !Number.isFinite(current)) return undefined;
    if (!this.values[itemId]) this.values[itemId] = {};
    if (!this.timestamps[itemId]) this.timestamps[itemId] = {};
    this.values[itemId][metric] = current;
    this.timestamps[itemId][metric] = observedAt;

    const previousValue = this.previous?.values?.[itemId]?.[metric];
    if (previousValue === undefined || current < previousValue) return undefined;
    return current - previousValue;
  }

  changePercent(itemId: string, metric: string): number | undefined {
    // Do not emit a synthetic change from a cached counter.
    if (!this.freshRates.has(`${itemId}\u0000${metric}`)) return undefined;
    const current = this.rates[itemId]?.[metric];
    const previous = this.previous?.rates?.[itemId]?.[metric];
    if (current === undefined || previous === undefined || previous <= 0) return undefined;
    return (current - previous) / previous * 100;
  }

  snapshot(): PanOsCounterSnapshot {
    return { timestamp: this.timestamp, values: this.values, timestamps: this.timestamps, rates: this.rates };
  }
}
