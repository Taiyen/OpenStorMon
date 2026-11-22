import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { F5CounterSnapshot } from '../Types';

/**
 * Computes per-second rates from cumulative F5 counters (bits in/out, total
 * connections, ...). Direct port of FortiGate's `CounterStateManager` - see
 * that file for the full rationale; behavior is identical:
 *
 *  1. previous fetch counters + timestamp are restored via `loadPrevious()`
 *  2. processors call `rate(item_id, metric, current_value)` to get a rate
 *     in counter-units per second; first fetch returns `null` (nothing to
 *     diff against) and counter wraparound / monotonic violation also
 *     yields `null`
 *  3. all current counters are kept in `currentValues` and persisted via
 *     `getSnapshot()` for the next fetch
 *
 * Wraparound handling: if `current < previous`, the counter rolled over (or
 * the device rebooted). We return `null` rather than guess, so the data
 * point shows as a gap on the graph instead of a misleading negative or
 * huge spike.
 */
export class CounterStateManager {
  private previous: F5CounterSnapshot | null = null;
  private currentTimestamp: number;
  private currentValues: F5CounterSnapshot['values'] = {};

  constructor(
    private readonly logger: ServiceLogger,
    timestamp: number,
  ) {
    this.currentTimestamp = timestamp;
  }

  /** Restore previous-fetch snapshot. Pass `undefined`/`null` on first run. */
  loadPrevious(snapshot: F5CounterSnapshot | undefined | null): void {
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
  getSnapshot(): F5CounterSnapshot {
    return {
      timestamp: this.currentTimestamp,
      values: this.currentValues,
    };
  }
}
