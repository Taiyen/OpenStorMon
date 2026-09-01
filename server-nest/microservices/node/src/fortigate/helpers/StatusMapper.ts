/**
 * Status mapping helpers for FortiGate vendor states -> XorMon NG four-state
 * health enum (`ok` / `warning` / `error` / `unknown`).
 *
 * Rules are derived from `02-input-data.md` section 7 and the vendor probe
 * code (`fortigate_exporter/pkg/probe/*.go`).
 */

export type HealthStatus = 'ok' | 'warning' | 'error' | 'unknown';

export interface HealthStatusResult {
  status: HealthStatus;
  reason: string;
}

const INTERFACE_DOWN_STATES = new Set(['down', 'no_link', 'disabled']);

const SDWAN_OK = new Set(['up']);
const SDWAN_DEGRADED = new Set(['error']);
const SDWAN_DOWN = new Set(['down']);
const SDWAN_DISABLED = new Set(['disable', 'disabled']);

const BGP_OK = new Set(['established']);
const BGP_WARNING = new Set(['active', 'connect', 'opensent', 'openconfirm']);
const BGP_ERROR = new Set(['idle', 'down']);

const OSPF_OK = new Set(['full']);
const OSPF_WARNING = new Set([
  'init',
  'twoway',
  'two-way',
  '2way',
  'exstart',
  'exchange',
  'loading',
  'attempt',
]);
const OSPF_ERROR = new Set(['down']);

const SWITCH_OK = new Set(['connected', 'authorized']);
const SWITCH_WARNING = new Set(['discovered']);
const SWITCH_ERROR = new Set(['offline', 'disconnected']);

const AP_OK = new Set(['connected']);
const AP_WARNING = new Set(['rebooted', 'reboot']);
const AP_ERROR = new Set(['down', 'disconnected', 'offline']);

const PORT_OK = new Set(['up']);
const PORT_ERROR = new Set(['down']);
const PORT_DISABLED = new Set(['disabled', 'disable']);

export class StatusMapper {
  // ------------- Generic helpers -------------

  /** Cast arbitrary scalar/object to a plain string (configuration-safe). */
  static extractString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') {
      const o = value as { name?: string; code?: string; id?: number };
      return o.name || o.code || (o.id != null ? String(o.id) : '');
    }
    return String(value);
  }

  /**
   * Drop obviously broken percentage samples (negative from counter resets,
   * NaN, or absurd magnitudes).
   */
  static sanitizePercent(v: number | null | undefined): number | null {
    if (v == null || Number.isNaN(v) || v < 0 || v > 10000) {
      return null;
    }
    return v;
  }

  // ------------- Per-subsystem mappers -------------

  static mapInterfaceLink(link: boolean | number | undefined, adminUp = true): HealthStatusResult {
    if (link === undefined || link === null) {
      return { status: 'unknown', reason: 'Link state unknown' };
    }
    const up = link === true || link === 1;
    if (up) return { status: 'ok', reason: '' };
    if (!adminUp) return { status: 'ok', reason: 'Admin down' };
    return { status: 'error', reason: 'Link down' };
  }

  /**
   * Coarse port-status mapper used by managed-switch-port. Disabled ports
   * report `ok` with a reason -- they are intentionally down.
   */
  static mapPortStatus(status: string | undefined): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Port state unknown' };
    const s = status.toLowerCase();
    if (PORT_DISABLED.has(s)) return { status: 'ok', reason: 'Disabled' };
    if (PORT_OK.has(s)) return { status: 'ok', reason: '' };
    if (PORT_ERROR.has(s)) return { status: 'error', reason: 'Port down' };
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  static mapIpsecTunnelState(state: string | undefined): HealthStatusResult {
    if (!state) return { status: 'unknown', reason: 'Tunnel state unknown' };
    const s = state.toLowerCase();
    if (s === 'up') return { status: 'ok', reason: '' };
    if (s === 'down') return { status: 'error', reason: 'Tunnel down' };
    return { status: 'unknown', reason: `Unknown: ${state}` };
  }

  static mapSdwanMember(status: string | undefined): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'SD-WAN state unknown' };
    const s = status.toLowerCase();
    if (SDWAN_OK.has(s)) return { status: 'ok', reason: '' };
    if (SDWAN_DISABLED.has(s)) return { status: 'unknown', reason: 'Disabled' };
    if (SDWAN_DEGRADED.has(s)) return { status: 'warning', reason: 'Degraded' };
    if (SDWAN_DOWN.has(s)) return { status: 'error', reason: 'Member down' };
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  /** Link-monitor uses the same vocabulary as SD-WAN members. */
  static mapLinkMonitor(status: string | undefined): HealthStatusResult {
    return this.mapSdwanMember(status);
  }

  /**
   * BGP neighbor state. FortiOS 7.0-7.4 returns enum values 1-6 (numeric);
   * 7.6+ returns one-hot strings. Both surface as the lowercase string we
   * receive after `state` extraction in the processor.
   */
  static mapBgpNeighbor(state: string | undefined): HealthStatusResult {
    if (!state) return { status: 'unknown', reason: 'BGP state unknown' };
    const s = state.toLowerCase();
    if (BGP_OK.has(s)) return { status: 'ok', reason: '' };
    if (BGP_WARNING.has(s)) return { status: 'warning', reason: `BGP ${state}` };
    if (BGP_ERROR.has(s)) return { status: 'error', reason: `BGP ${state}` };
    return { status: 'unknown', reason: `Unknown: ${state}` };
  }

  static mapOspfNeighbor(state: string | undefined): HealthStatusResult {
    if (!state) return { status: 'unknown', reason: 'OSPF state unknown' };
    const s = state.toLowerCase();
    if (OSPF_OK.has(s)) return { status: 'ok', reason: '' };
    if (OSPF_ERROR.has(s)) return { status: 'error', reason: `OSPF ${state}` };
    if (OSPF_WARNING.has(s)) return { status: 'warning', reason: `OSPF ${state}` };
    return { status: 'unknown', reason: `Unknown: ${state}` };
  }

  static mapManagedSwitch(status: string | undefined): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Switch status unknown' };
    const s = status.toLowerCase();
    if (SWITCH_OK.has(s)) return { status: 'ok', reason: '' };
    if (SWITCH_WARNING.has(s)) return { status: 'warning', reason: `Switch ${status}` };
    if (SWITCH_ERROR.has(s)) return { status: 'error', reason: `Switch ${status}` };
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  /**
   * FortiSwitch fan status from managed-switch/health (`summary.fan.fan.value`).
   * FortiOS reports "OK" (uppercase); Zabbix triggers on `fan_status <> "OK"`.
   */
  static mapSwitchFan(fan: string | undefined): HealthStatusResult {
    if (!fan) return { status: 'unknown', reason: 'Fan status unknown' };
    if (fan.toLowerCase() === 'ok') return { status: 'ok', reason: '' };
    return { status: 'warning', reason: `Fan ${fan}` };
  }

  /**
   * FortiSwitch overall health from managed-switch/health (`summary.overall`).
   * Severity mirrors the Zabbix `health_num` mapping: good/ok/healthy -> ok,
   * empty/unknown/none -> unknown, anything else -> warning (not healthy).
   */
  static mapSwitchOverallHealth(health: string | undefined): HealthStatusResult {
    const h = (health ?? '').toLowerCase();
    if (h === 'good' || h === 'ok' || h === 'healthy') return { status: 'ok', reason: '' };
    if (h === '' || h === 'unknown' || h === 'none' || h === 'null' || h === 'undefined') {
      return { status: 'unknown', reason: 'Overall health unknown' };
    }
    return { status: 'warning', reason: `Overall health ${health}` };
  }

  static mapManagedAp(status: string | undefined): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'AP status unknown' };
    const s = status.toLowerCase();
    if (AP_OK.has(s)) return { status: 'ok', reason: '' };
    if (AP_WARNING.has(s)) return { status: 'warning', reason: `AP ${status}` };
    if (AP_ERROR.has(s)) return { status: 'error', reason: `AP ${status}` };
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  /**
   * Device rollup. Worst severity across CPU/memory/sensor/connection wins.
   * Thresholds follow `02-input-data.md` section 7 (CPU > 90 -> warning,
   * memory > 95 -> warning, sensor alarm -> error).
   */
  static mapDeviceRollup(args: {
    cpuPercent?: number | null;
    memPercent?: number | null;
    sensorAlarms?: number;
    connectionOk?: boolean;
  }): HealthStatusResult {
    const reasons: string[] = [];
    let worst: HealthStatus = 'ok';
    if (args.connectionOk === false) {
      return { status: 'error', reason: 'Connection failed' };
    }
    if ((args.sensorAlarms ?? 0) > 0) {
      worst = 'error';
      reasons.push(`Sensor alarms: ${args.sensorAlarms}`);
    }
    if (args.cpuPercent != null && args.cpuPercent >= 90) {
      worst = StatusMapper.escalate(worst, 'warning');
      reasons.push(`CPU ${args.cpuPercent.toFixed(1)}%`);
    }
    if (args.memPercent != null && args.memPercent >= 95) {
      worst = StatusMapper.escalate(worst, 'warning');
      reasons.push(`Memory ${args.memPercent.toFixed(1)}%`);
    }
    return { status: worst, reason: reasons.join(', ') };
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
    const suffix = unit ? `${unit}` : '';
    if (value >= errorFrom) {
      return { status: 'error', reason: `${valueLabel} ${value.toFixed(1)}${suffix}` };
    }
    if (value >= warningFrom) {
      return { status: 'warning', reason: `${valueLabel} ${value.toFixed(1)}${suffix}` };
    }
    return { status: 'ok', reason: '' };
  }

  static mapSessionUtilization(value: number | null | undefined): HealthStatusResult {
    return this.mapThreshold(value, 70, 90, 'Session utilization', '%');
  }

  static mapConserveMode(
    enabled: boolean,
    memoryPercent?: number | null,
  ): HealthStatusResult {
    if (enabled) {
      return { status: 'error', reason: 'Conserve mode enabled' };
    }
    if (memoryPercent != null && memoryPercent >= 88) {
      return { status: 'warning', reason: `Conserve risk: memory ${memoryPercent.toFixed(1)}%` };
    }
    return { status: 'ok', reason: '' };
  }

  static mapSdwanSlaTargets(values: number[] | undefined): HealthStatusResult {
    if (!Array.isArray(values) || values.length === 0) {
      return { status: 'unknown', reason: 'SLA targets unavailable' };
    }
    const failed = values.filter(v => Number(v) === 0).length;
    if (failed > 0) {
      return { status: 'error', reason: `SLA targets failed: ${failed}` };
    }
    return { status: 'ok', reason: '' };
  }

  static escalate(current: HealthStatus, candidate: HealthStatus): HealthStatus {
    const order: Record<HealthStatus, number> = { ok: 0, unknown: 1, warning: 2, error: 3 };
    return order[candidate] > order[current] ? candidate : current;
  }

  /** True if the interface is administratively down (used to silence link=down alerts). */
  static interfaceIsAdminDown(state: string | undefined): boolean {
    if (!state) return false;
    return INTERFACE_DOWN_STATES.has(state.toLowerCase());
  }
}
