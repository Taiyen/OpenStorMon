/** Unified health status result used by all processors. */
export interface HealthStatusResult {
  status: 'ok' | 'warning' | 'error' | 'unknown';
  reason: string;
}

export interface HealthStatusEntry {
  item_id: string;
  label: string;
  status: string;
  data: string;
}

type HealthSeverity = HealthStatusResult['status'];

const SEVERITY_RANK: Record<HealthSeverity, number> = {
  error: 3,
  warning: 2,
  unknown: 1,
  ok: 0,
};

// Lifecycle states - benign transient/intentional admin actions.
// Mapped to status: 'ok' with capitalized status as reason hint, so they
// don't trigger warning alerts during routine cloud sync / provisioning /
// admin-initiated operations.
const CLUSTER_LIFECYCLE = new Set(['syncing', 'provisioning', 'pending', 'initializing', 'removing']);
const SERVER_LIFECYCLE = new Set(['provisioning', 'syncing', 'removing', 'pending', 'initializing']);
const ZONE_LIFECYCLE = new Set(['syncing', 'initializing']);
const INSTANCE_LIFECYCLE = new Set([
  'starting', 'stopping', 'restarting', 'suspending',
  'pending', 'provisioning', 'removing', 'pendingremoval',
  'resizing', 'restoring', 'cloning', 'finishing',
]);

// Plain ok terminal states per mapper.
const SERVER_OK = new Set(['provisioned']);
const INSTANCE_OK = new Set(['running', 'provisioned']);

// Real warning states - cluster/host/zone share, instance has its own.
const GENERIC_WARNING = new Set(['warning', 'degraded']);
// 'stopped'/'suspended'/'cancelled' are terminal non-running VM states - admin
// surfaces them as "VM not running" rather than lifecycle transitions.
const INSTANCE_WARNING = new Set(['warning', 'stopped', 'suspended', 'cancelled']);

// Real error states.
const GENERIC_ERROR = new Set(['error', 'failed', 'offline', 'critical']);
const INSTANCE_ERROR = new Set(['failed', 'denied', 'error', 'offline']);

// Generic ok set kept for backward compat - used by mapEntityStatus only.
const GENERIC_OK = new Set(['ok', 'running', 'provisioned', 'connected', 'online', 'active']);
const GENERIC_ENTITY_WARNING = new Set(['warning', 'syncing', 'degraded', 'unknown']);
const GENERIC_ENTITY_ERROR = new Set(['error', 'critical', 'failed', 'offline']);

// Appliance /api/health subsystem status
const HEALTH_SUBSYSTEM_OK = new Set(['ok', 'good', 'green']);
const HEALTH_SUBSYSTEM_WARNING = new Set(['warning', 'yellow', 'busy']);
const HEALTH_SUBSYSTEM_ERROR = new Set(['error', 'critical', 'red']);

export class StatusMapper {

  // -- Appliance /api/health subsystem --

  static mapHealthSubsystem(status: string | undefined): 'ok' | 'warning' | 'error' | 'unknown' {
    if (!status) return 'unknown';
    const s = status.toLowerCase();
    if (HEALTH_SUBSYSTEM_OK.has(s)) return 'ok';
    if (HEALTH_SUBSYSTEM_WARNING.has(s)) return 'warning';
    if (HEALTH_SUBSYSTEM_ERROR.has(s)) return 'error';
    return 'unknown';
  }

  // -- Instance / VM --

  static mapInstanceStatus(
    status: string | undefined,
    statusMessage?: string,
    errorMessage?: string,
  ): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Unknown' };
    const s = status.toLowerCase();

    if (INSTANCE_OK.has(s)) {
      return { status: 'ok', reason: '' };
    }
    if (INSTANCE_LIFECYCLE.has(s)) {
      return { status: 'ok', reason: capitalize(s) };
    }
    if (s === 'unknown') {
      return { status: 'unknown', reason: 'Unknown' };
    }
    if (INSTANCE_WARNING.has(s)) {
      const msg = statusMessage;
      if (s === 'warning') {
        return { status: 'warning', reason: msg ? `Warning: ${msg}` : 'Warning' };
      }
      return { status: 'warning', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    if (INSTANCE_ERROR.has(s)) {
      const msg = errorMessage || statusMessage;
      return { status: 'error', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  // -- Server / Host --

  static mapServerStatus(
    status: string | undefined,
    statusMessage?: string,
    errorMessage?: string,
  ): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Unknown' };
    const s = status.toLowerCase();

    if (SERVER_OK.has(s)) {
      return { status: 'ok', reason: '' };
    }
    if (SERVER_LIFECYCLE.has(s)) {
      return { status: 'ok', reason: capitalize(s) };
    }
    if (s === 'unknown') {
      return { status: 'unknown', reason: 'Unknown' };
    }
    if (GENERIC_WARNING.has(s)) {
      const msg = statusMessage;
      if (s === 'warning') {
        return { status: 'warning', reason: msg ? `Warning: ${msg}` : 'Warning' };
      }
      return { status: 'warning', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    if (GENERIC_ERROR.has(s)) {
      const msg = errorMessage || statusMessage;
      return { status: 'error', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  static mapPowerState(state: string | undefined): HealthStatusResult {
    if (!state) return { status: 'unknown', reason: 'Power state unknown' };
    const s = state.toLowerCase();
    if (['on', 'poweredon'].includes(s)) return { status: 'ok', reason: '' };
    if (['off', 'poweredoff'].includes(s)) return { status: 'warning', reason: 'Powered off' };
    if (['paused', 'suspended'].includes(s)) return { status: 'warning', reason: 'Paused' };
    return { status: 'unknown', reason: 'Power state unknown' };
  }

  /**
   * Combined host health: server status, power state, NIC state, maintenance mode.
   */
  static mapHostHealth(host: {
    status?: string;
    statusMessage?: string;
    errorMessage?: string;
    powerState?: string;
    maintenanceMode?: boolean;
    interfaces?: Array<{
      name?: string;
      displayName?: string;
      active?: boolean;
      primaryInterface?: boolean;
    }>;
  }): HealthStatusResult {
    const parts: HealthStatusResult[] = [
      StatusMapper.mapServerStatus(host.status, host.statusMessage, host.errorMessage),
      StatusMapper.mapPowerState(host.powerState),
    ];
    const ifaceHs = StatusMapper.mapInterfacesHealth(host.interfaces);
    if (ifaceHs) {
      parts.push(ifaceHs);
    }
    if (host.maintenanceMode === true) {
      parts.push({ status: 'warning', reason: 'Maintenance mode' });
    }
    return StatusMapper.mergeHealthResults(parts);
  }

  /** Host NIC health from Morpheus server.interfaces[].active. */
  static mapInterfacesHealth(
    interfaces?: Array<{
      name?: string;
      displayName?: string;
      active?: boolean;
      primaryInterface?: boolean;
    }>,
  ): HealthStatusResult | null {
    if (!interfaces?.length) {
      return null;
    }
    const inactive = interfaces.filter(iface => iface.active === false);
    if (inactive.length === 0) {
      return null;
    }
    const names = inactive
      .map((iface, idx) => iface.name || iface.displayName || `interface-${String(idx + 1)}`)
      .join(', ');
    const primaryDown = inactive.some(iface => iface.primaryInterface === true);
    return {
      status: primaryDown ? 'error' : 'warning',
      reason: `Network interface inactive: ${names}`,
    };
  }

  /** Logical Morpheus network health (active flag + status field). */
  static mapNetworkHealth(
    status?: string,
    active?: boolean,
  ): HealthStatusResult {
    if (active === false) {
      return { status: 'warning', reason: 'Network inactive' };
    }
    if (status) {
      const mapped = StatusMapper.mapEntityStatus(status);
      if (mapped === 'ok') {
        return { status: 'ok', reason: '' };
      }
      if (mapped === 'warning') {
        return { status: 'warning', reason: `Network: ${status}` };
      }
      if (mapped === 'error') {
        return { status: 'error', reason: `Network: ${status}` };
      }
    }
    if (active === true) {
      return { status: 'ok', reason: '' };
    }
    return { status: 'unknown', reason: 'Unknown' };
  }

  static mergeHealthResults(parts: HealthStatusResult[]): HealthStatusResult {
    let overall: HealthSeverity = 'ok';
    const reasons: string[] = [];
    for (const part of parts) {
      if (SEVERITY_RANK[part.status] > SEVERITY_RANK[overall]) {
        overall = part.status;
      }
      if (part.reason) {
        reasons.push(part.reason);
      }
    }
    if (overall === 'ok') {
      return { status: 'ok', reason: '' };
    }
    return { status: overall, reason: [...new Set(reasons)].join('; ') };
  }

  /**
   * Whether a child health entry should bubble up to the appliance device HS
   * (used for HW Events / alerting on the root Morpheus item).
   */
  static shouldBubbleToDevice(entry: Pick<HealthStatusEntry, 'item_id' | 'status'>): boolean {
    if (entry.status !== 'warning' && entry.status !== 'error') {
      return false;
    }
    // VM warnings (stopped/suspended/etc.) are too noisy for appliance-level alerts.
    if (entry.item_id.includes('_vm_') && entry.status === 'warning') {
      return false;
    }
    // Host NIC problems are summarized on the host entry itself.
    if (entry.item_id.includes('_host_interface_')) {
      return false;
    }
    return true;
  }

  /**
   * Merge infrastructure problems into the root device health status so that
   * HealthStatusTask (device-only idMap) can raise HW Events and alerts.
   */
  static mergeDeviceHealth(
    device: HealthStatusEntry,
    allStatuses: HealthStatusEntry[],
    deviceItemId: string,
    maxProblems = 12,
  ): HealthStatusEntry {
    const problemParts: string[] = [];
    if (device.data) {
      problemParts.push(device.data);
    }

    let overall: HealthSeverity = (device.status as HealthSeverity) || 'ok';

    for (const child of allStatuses) {
      if (child.item_id === deviceItemId) {
        continue;
      }
      if (!StatusMapper.shouldBubbleToDevice(child)) {
        continue;
      }
      const childSeverity = child.status as HealthSeverity;
      if (SEVERITY_RANK[childSeverity] > SEVERITY_RANK[overall]) {
        overall = childSeverity;
      }
      const childReason = child.data
        ? `${child.label}: ${child.data}`
        : `${child.label}: ${child.status}`;
      if (!problemParts.includes(childReason)) {
        problemParts.push(childReason);
      }
    }

    if (overall === 'ok') {
      return { ...device, status: 'ok', data: '' };
    }

    let data: string;
    if (problemParts.length <= maxProblems) {
      data = problemParts.join('; ');
    } else {
      data = `${problemParts.slice(0, maxProblems).join('; ')}; ... and ${String(problemParts.length - maxProblems)} more`;
    }

    return { ...device, status: overall, data };
  }

  // -- Cluster --

  static mapClusterStatus(
    status: string | undefined,
    statusMessage?: string,
  ): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Unknown' };
    const s = status.toLowerCase();

    if (s === 'ok') {
      return { status: 'ok', reason: '' };
    }
    if (CLUSTER_LIFECYCLE.has(s)) {
      return { status: 'ok', reason: capitalize(s) };
    }
    if (s === 'unknown') {
      return { status: 'unknown', reason: 'Unknown' };
    }
    if (GENERIC_WARNING.has(s)) {
      const msg = statusMessage;
      if (s === 'warning') {
        return { status: 'warning', reason: msg ? `Warning: ${msg}` : 'Warning' };
      }
      return { status: 'warning', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    if (GENERIC_ERROR.has(s)) {
      const msg = statusMessage;
      return { status: 'error', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  // -- Zone / Cloud --

  static mapZoneStatus(
    status: string | undefined,
    statusMessage?: string,
  ): HealthStatusResult {
    if (!status) return { status: 'unknown', reason: 'Unknown' };
    const s = status.toLowerCase();

    if (s === 'ok') {
      return { status: 'ok', reason: '' };
    }
    if (ZONE_LIFECYCLE.has(s)) {
      return { status: 'ok', reason: capitalize(s) };
    }
    if (s === 'unknown') {
      return { status: 'unknown', reason: 'Unknown' };
    }
    if (GENERIC_WARNING.has(s)) {
      const msg = statusMessage;
      if (s === 'warning') {
        return { status: 'warning', reason: msg ? `Warning: ${msg}` : 'Warning' };
      }
      return { status: 'warning', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    if (GENERIC_ERROR.has(s)) {
      const msg = statusMessage;
      return { status: 'error', reason: msg ? `${capitalize(s)}: ${msg}` : capitalize(s) };
    }
    return { status: 'unknown', reason: `Unknown: ${status}` };
  }

  // -- Generic entity status (backward compat for simple cases) --

  static mapEntityStatus(status: string | undefined): 'ok' | 'warning' | 'error' | 'unknown' {
    if (!status) return 'unknown';
    const s = status.toLowerCase();
    if (GENERIC_OK.has(s)) return 'ok';
    if (GENERIC_ENTITY_WARNING.has(s)) return 'warning';
    if (GENERIC_ENTITY_ERROR.has(s)) return 'error';
    return 'unknown';
  }

  static extractString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object' && value !== null) {
      const o = value as { name?: string; code?: string; id?: number };
      return o.name || o.code || String(o.id ?? '');
    }
    return String(value);
  }
}

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
