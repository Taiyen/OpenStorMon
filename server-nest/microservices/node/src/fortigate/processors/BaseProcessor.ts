import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type {
  ArchitectureNode,
} from '../helpers/ObjectHierarchyHelper';
import type { CounterStateManager } from '../helpers/CounterStateManager';
import type { FortigateFetchedData } from '../Types';

/**
 * Output produced by a single processor for the health phase.
 *
 * `statuses` - one entry per item written to the `health_status` table via
 *              `serviceClient.saveStatus(...)`. The MetricsAggregator merges
 *              the per-processor arrays.
 * `data`     - per-item HealthStatus snapshot fed into
 *              `serviceClient.saveConfJSON(map, FileType.HS)`. Keyed by
 *              item_id, value is a small object with `label`, `type`, etc.
 */
export interface ProcessorHealthOutput {
  statuses: HealthStatusItem[];
  data: Record<string, HealthStatusEntry>;
}

export interface HealthStatusItem {
  item_id: string;
  label: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data?: string;
  type?: string;
}

export interface HealthSubState {
  category: string;
  key: string;
  label: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  reason: string;
  value?: number;
}

export interface HealthStatusEntry {
  label: string;
  type: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
  /** JSON-serialized HealthSubState[] persisted through saveConfJSON(FileType.HS). */
  items?: string;
}

/** subsystem -> item_id -> unix_seconds -> metric_key -> number. */
export type PerformanceLayer = Record<string, Record<string, Record<string, Record<string, number>>>>;

/** item_id -> property_name -> stringified value. */
export type ConfigurationLayer = Record<string, Record<string, string>>;

/**
 * Abstract base shared by all 12 FortiGate processors.
 *
 * Each subclass overrides the four phases. Default implementations return
 * empty results so processors that do not own a particular phase (e.g.
 * `ManagedSwitchProcessor` does not produce a `metrics_*` table; it
 * delegates perf to `ManagedSwitchPortProcessor`) can omit the override.
 */
export abstract class BaseProcessor {
  /**
   * Top-level hw_type bucket this processor's performance rows belong to.
   * Defaults to 'fortigate'; ManagedSwitchProcessor and
   * ManagedSwitchPortProcessor override to 'fortiswitch' so that
   * `MetricsAggregator` routes their perf rows into the right partition of
   * the payload sent to `metrics.controller.ts /api/metrics/v3/data/store`.
   */
  static readonly OUTPUT_HW_TYPE: string = 'fortigate';

  /**
   * Optional rate engine. Set by `MetricsAggregator` after constructing a
   * processor. When unset (e.g. unit tests), `ratePerSec()` returns null.
   */
  protected counterManager?: CounterStateManager;

  constructor(
    protected readonly hostcfgId: string,
    protected readonly logger: ServiceLogger,
  ) {}

  /** Inject (or replace) the counter rate engine. */
  setCounterManager(mgr: CounterStateManager): void {
    this.counterManager = mgr;
  }

  /**
   * Return delta-per-second of `currentCounter` for `(itemId, metric)`.
   * Returns null on first fetch / wraparound / missing manager.
   */
  protected ratePerSec(itemId: string, metric: string, currentCounter: number | null | undefined): number | null {
    if (!this.counterManager) return null;
    return this.counterManager.rate(itemId, metric, currentCounter);
  }

  /** Phase 1: ObjectItem nodes for this subsystem. */
  generateArchitecture(_data: FortigateFetchedData): ArchitectureNode[] {
    return [];
  }

  /** Phase 2: per-item health rollup + saveConfJSON(FileType.HS) snapshot. */
  generateHealthStatus(_data: FortigateFetchedData): ProcessorHealthOutput {
    return { statuses: [], data: {} };
  }

  /** Phase 3: configuration string properties (item_id -> { prop: value }). */
  generateConfiguration(_data: FortigateFetchedData): ConfigurationLayer {
    return {};
  }

  /** Phase 4: performance time series (subsystem -> item_id -> ts -> metric -> number). */
  generatePerformance(_data: FortigateFetchedData, _timestamp: number): PerformanceLayer {
    return {};
  }

  // ------------- Helpers used by subclasses -------------

  /** Plain-string conversion safe for `saveConfJSON` (rejects nested objects). */
  protected str(v: unknown): string {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') {
      const o = v as { name?: string; code?: string; id?: number };
      return o.name || o.code || (o.id != null ? String(o.id) : '');
    }
    return String(v);
  }

  /** Boolean -> "0"/"1" for configuration consistency. */
  protected boolStr(v: unknown): string {
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (v === 0 || v === '0' || v === 'false' || v === false) return '0';
    if (v === 1 || v === '1' || v === 'true' || v === true) return '1';
    return '';
  }

  /** Convert a vendor `up`/`down`-ish value to 0/1 for time-series storage. */
  protected up(state: unknown): number {
    if (state === true || state === 1) return 1;
    if (typeof state === 'string' && state.toLowerCase() === 'up') return 1;
    return 0;
  }

  /** Add a metric row into the four-layer perf map. */
  protected addPerf(
    perf: PerformanceLayer,
    subsystem: string,
    itemId: string,
    timestamp: number,
    metrics: Record<string, number | null | undefined>,
  ): void {
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(metrics)) {
      if (v == null || Number.isNaN(v)) continue;
      cleaned[k] = v as number;
    }
    if (Object.keys(cleaned).length === 0) return;
    if (!perf[subsystem]) perf[subsystem] = {};
    if (!perf[subsystem][itemId]) perf[subsystem][itemId] = {};
    perf[subsystem][itemId][String(timestamp)] = cleaned;
  }

  /** Build a HealthStatusEntry without repeating the boilerplate. */
  protected hsEntry(
    label: string,
    status: HealthStatusItem['status'],
    reason: string,
  ): HealthStatusEntry {
    return { label, type: 'health', status, data: reason };
  }

  /**
   * Build HealthStatusEntry with structured sub-states serialized for HS tabs.
   * The `items` payload is stored as JSON string because item_properties values
   * are persisted as scalar strings in the metrics server.
   */
  protected hsEntryWithItems(
    label: string,
    items: HealthSubState[],
    fallbackReason = '',
  ): HealthStatusEntry {
    let status: HealthStatusItem['status'] = 'ok';
    const reasons: string[] = [];
    for (const item of items) {
      status = this.escalateStatus(status, item.status);
      if (item.status !== 'ok' && item.reason) {
        reasons.push(item.reason);
      }
    }
    return {
      label,
      type: 'health',
      status,
      data: reasons.join(', ') || fallbackReason,
      items: JSON.stringify(items),
    };
  }

  protected escalateStatus(
    current: HealthStatusItem['status'],
    candidate: HealthStatusItem['status'],
  ): HealthStatusItem['status'] {
    const order: Record<HealthStatusItem['status'], number> = {
      ok: 0,
      unknown: 1,
      warning: 2,
      error: 3,
    };
    return order[candidate] > order[current] ? candidate : current;
  }
}

export type { ArchitectureNode };
