import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { FortigateCounterSnapshot } from '../Types';

/**
 * Computes per-second rates from cumulative FortiOS counters.
 *
 * FortiOS exposes byte / packet counters only as absolute (since-boot)
 * values. Standard SNMP-style monitoring needs rates (units/sec). This
 * manager bridges that gap:
 *
 *  1. previous fetch counters + timestamp are restored via `loadPrevious()`
 *  2. processors call `rate(item_id, metric, current_value)` to get a rate
 *     in counter-units per second; first fetch returns `null` (nothing to
 *     diff against) and counter wraparound / monotonic violation also
 *     yields `null`
 *  3. all current counters are kept in `currentValues` and persisted via
 *     `getSnapshot()` for the next fetch
 *
 * Wraparound handling: if `current < previous`, the counter rolled over
 * (or device rebooted). We return `null` rather than guess, so the data
 * point shows as a gap on the graph instead of a misleading negative or
 * huge spike.
 *
 * Time skew: if `dt <= 0` we also return `null` (clock issue); a long
 * interval (> 24h) is allowed but reported as a debug log so very old
 * snapshots can be detected.
 */
export class CounterStateManager {
  private previous: FortigateCounterSnapshot | null = null;
  private currentTimestamp: number;
  private currentValues: FortigateCounterSnapshot['values'] = {};

  constructor(
    private readonly logger: ServiceLogger,
    timestamp: number,
  ) {
    this.currentTimestamp = timestamp;
  }

  /** Restore previous-fetch snapshot. Pass `undefined` on first run. */
  loadPrevious(snapshot: FortigateCounterSnapshot | undefined | null): void {
    if (!snapshot || typeof snapshot.timestamp !== 'number' || !snapshot.values) {
      this.previous = null;
      return;
    }
    this.previous = snapshot;
    const ageSec = this.currentTimestamp - snapshot.timestamp;
    if (ageSec > 24 * 3600) {
      this.logger.debug(`Previous counter snapshot is ${Math.round(ageSec / 3600)}h old; first sample after long downtime may be skipped.`, 1);
    }
  }

  /**
   * Returns delta-per-second for `metric` of `itemId`, or `null` if no
   * previous baseline is available, the counter rolled over, or `dt <= 0`.
   * Always records `current` so it becomes the baseline for next fetch.
   */
  rate(itemId: string, metric: string, current: number | null | undefined): number | null {
    if (current == null || !Number.isFinite(current)) {
      return null;
    }
    if (!this.currentValues[itemId]) {
      this.currentValues[itemId] = {};
    }
    this.currentValues[itemId][metric] = current;

    if (!this.previous) {
      return null;
    }
    const prevItem = this.previous.values[itemId];
    if (!prevItem) return null;
    const prev = prevItem[metric];
    if (typeof prev !== 'number') return null;

    const dt = this.currentTimestamp - this.previous.timestamp;
    if (dt <= 0) return null;
    if (current < prev) {
      // Counter wrap or reboot.
      return null;
    }
    return (current - prev) / dt;
  }

  /** Snapshot of counters captured during this fetch. Pass to `saveData`. */
  getSnapshot(): FortigateCounterSnapshot {
    return {
      timestamp: this.currentTimestamp,
      values: this.currentValues,
    };
  }
}
