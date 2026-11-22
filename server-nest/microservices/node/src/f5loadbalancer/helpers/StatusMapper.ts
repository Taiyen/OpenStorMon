/**
 * Status mapping helpers for F5 vendor states -> XorMon NG four-state health
 * enum (`ok` / `warning` / `error` / `unknown`). Trimmed down from the
 * FortiGate helper of the same name to just the "node"/"pool"/"device"
 * subsystems.
 */

export type HealthStatus = 'ok' | 'warning' | 'error' | 'unknown';

export interface HealthStatusResult {
  status: HealthStatus;
  reason: string;
}

const NODE_OK = new Set(['up', 'available', 'enabled']);
const NODE_ERROR = new Set(['down', 'offline']);
const NODE_DISABLED = new Set(['disabled']);

export class StatusMapper {
  /**
   * Combines LTM node monitor/availability/enabled state into one health
   * result. `up`+`available`+`enabled` -> ok; `down`/`offline` -> error;
   * `disabled` -> ok (intentionally taken out of service); else unknown.
   */
  static mapNodeStatus(
    monitorStatus: string | undefined,
    availabilityState: string | undefined,
    enabledState: string | undefined,
    reason?: string,
  ): HealthStatusResult {
    const enabled = (enabledState ?? '').toLowerCase();
    if (NODE_DISABLED.has(enabled)) {
      return { status: 'ok', reason: reason || 'Disabled' };
    }
    const monitor = (monitorStatus ?? '').toLowerCase();
    const availability = (availabilityState ?? '').toLowerCase();
    if (NODE_OK.has(monitor) || NODE_OK.has(availability)) {
      return { status: 'ok', reason: reason || '' };
    }
    if (NODE_ERROR.has(monitor) || NODE_ERROR.has(availability)) {
      return { status: 'error', reason: reason || 'Node down' };
    }
    return { status: 'unknown', reason: reason || `Unknown: ${monitorStatus ?? availabilityState}` };
  }

  /**
   * Pool health: a pool with zero active members can't serve traffic even
   * if the pool object itself is "available", so that takes priority over
   * the availability/enabled state (same ok/error/unknown vocabulary as
   * `mapNodeStatus`).
   */
  static mapPoolStatus(
    availabilityState: string | undefined,
    enabledState: string | undefined,
    activeMemberCnt: number | undefined,
    reason?: string,
  ): HealthStatusResult {
    const enabled = (enabledState ?? '').toLowerCase();
    if (NODE_DISABLED.has(enabled)) {
      return { status: 'ok', reason: reason || 'Disabled' };
    }
    if (activeMemberCnt === 0) {
      return { status: 'error', reason: reason || 'No active pool members' };
    }
    const availability = (availabilityState ?? '').toLowerCase();
    if (NODE_OK.has(availability)) {
      return { status: 'ok', reason: reason || '' };
    }
    if (NODE_ERROR.has(availability)) {
      return { status: 'error', reason: reason || 'Pool down' };
    }
    return { status: 'unknown', reason: reason || `Unknown: ${availabilityState}` };
  }

  /** Generic threshold mapper: error threshold has priority over warning. */
  static mapThreshold(
    value: number | null | undefined,
    warningFrom: number,
    errorFrom: number,
    valueLabel: string,
    unit = '',
  ): HealthStatusResult {
    if (value == null || Number.isNaN(value)) {
      return { status: 'unknown', reason: `${valueLabel} unavailable` };
    }
    if (value >= errorFrom) {
      return { status: 'error', reason: `${valueLabel} ${value.toFixed(1)}${unit}` };
    }
    if (value >= warningFrom) {
      return { status: 'warning', reason: `${valueLabel} ${value.toFixed(1)}${unit}` };
    }
    return { status: 'ok', reason: '' };
  }

  /**
   * Maps `/mgmt/tm/cm/sync-status`'s `color` field directly to the health
   * enum - unlike `mapThreshold`, the API already did the health judgment
   * (green/yellow/red), so this just translates vocabulary.
   */
  static mapColorStatus(color: string | undefined, reason?: string): HealthStatusResult {
    const c = (color ?? '').toLowerCase();
    if (c === 'green') return { status: 'ok', reason: reason || '' };
    if (c === 'yellow') return { status: 'warning', reason: reason || 'Sync pending' };
    if (c === 'red') return { status: 'error', reason: reason || 'Sync error' };
    return { status: 'unknown', reason: reason || 'HA sync unavailable' };
  }

  /** Link-state mapper for physical interfaces / LACP trunks: "up" -> ok, "down" -> error, else unknown. */
  static mapLinkStatus(operationalStatus: string | undefined): HealthStatusResult {
    const status = (operationalStatus ?? '').toLowerCase();
    if (status === 'up') return { status: 'ok', reason: '' };
    if (status === 'down') return { status: 'error', reason: 'Link down' };
    return { status: 'unknown', reason: `Unknown: ${operationalStatus}` };
  }

  static escalate(current: HealthStatus, candidate: HealthStatus): HealthStatus {
    const order: Record<HealthStatus, number> = { ok: 0, unknown: 1, warning: 2, error: 3 };
    return order[candidate] > order[current] ? candidate : current;
  }
}
