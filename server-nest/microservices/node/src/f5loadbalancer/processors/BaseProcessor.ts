import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { ArchitectureNode } from '../helpers/ObjectHierarchyHelper';
import type { CounterStateManager } from '../helpers/CounterStateManager';
import type { F5FetchedData } from '../Types';

/**
 * Output produced by a single processor for the health phase.
 *
 * `statuses` - one entry per item written to the `health_status` table via
 *              `serviceClient.saveStatus(...)`.
 * `data`     - per-item HealthStatus snapshot fed into
 *              `serviceClient.saveConfJSON(map, FileType.HS)`.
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

export interface HealthStatusEntry {
  label: string;
  type: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
  /** JSON-serialized HealthSubState[] persisted through saveConfJSON(FileType.HS). */
  items?: string;
}

/** One individual check (e.g. CPU, Memory) rolled up into a device's HealthStatusEntry. */
export interface HealthSubState {
  category: string;
  key: string;
  label: string;
  status: HealthStatusItem['status'];
  reason: string;
  value?: number;
}

/** subsystem -> item_id -> unix_seconds -> metric_key -> number. */
export type PerformanceLayer = Record<string, Record<string, Record<string, Record<string, number>>>>;

/** item_id -> property_name -> stringified value. */
export type ConfigurationLayer = Record<string, Record<string, string>>;

/**
 * Abstract base shared by F5 processors, mirroring FortiGate's BaseProcessor.
 */
export abstract class BaseProcessor {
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
  generateArchitecture(_data: F5FetchedData): ArchitectureNode[] {
    return [];
  }

  /** Phase 2: per-item health rollup + saveConfJSON(FileType.HS) snapshot. */
  generateHealthStatus(_data: F5FetchedData): ProcessorHealthOutput {
    return { statuses: [], data: {} };
  }

  /** Phase 3: configuration string properties (item_id -> { prop: value }). */
  generateConfiguration(_data: F5FetchedData): ConfigurationLayer {
    return {};
  }

  /** Phase 4: performance time series (subsystem -> item_id -> ts -> metric -> number). */
  generatePerformance(_data: F5FetchedData, _timestamp: number): PerformanceLayer {
    return {};
  }

  // ------------- Helpers used by subclasses -------------

  /** Plain-string conversion safe for `saveConfJSON` (rejects nested objects). */
  protected str(v: unknown): string {
    if (v === null || v === undefined) return '';
    return String(v);
  }

  /** Boolean -> "0"/"1" for configuration consistency. */
  protected boolStr(v: unknown): string {
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (v === 0 || v === '0' || v === 'false' || v === false) return '0';
    if (v === 1 || v === '1' || v === 'true' || v === true) return '1';
    return '';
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
      if (v == null || !Number.isFinite(v)) continue;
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
   * Build a HealthStatusEntry with structured sub-states serialized for the
   * device Health Status page (F5loadbalancerHealthstatusPage). The `items`
   * payload is stored as a JSON string because item_properties values are
   * persisted as scalar strings in the metrics server. Mirrors FortiGate's
   * BaseProcessor.hsEntryWithItems.
   */
  protected hsEntryWithItems(
    label: string,
    items: HealthSubState[],
    fallbackReason = '',
  ): HealthStatusEntry {
    const order: Record<HealthStatusItem['status'], number> = { ok: 0, unknown: 1, warning: 2, error: 3 };
    let status: HealthStatusItem['status'] = 'ok';
    const reasons: string[] = [];
    for (const item of items) {
      if (order[item.status] > order[status]) status = item.status;
      if (item.status !== 'ok' && item.reason) reasons.push(item.reason);
    }
    return {
      label,
      type: 'health',
      status,
      data: reasons.join(', ') || fallbackReason,
      items: JSON.stringify(items),
    };
  }
}

export type { ArchitectureNode };
