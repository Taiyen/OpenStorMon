import type { ArchitectureNode } from './ObjectHierarchyHelper';
import type { HealthStatusItem } from '../processors/BaseProcessor';

/** Object saved between fetches so a failed run can still report per-item availability. */
export interface F5SavedSubItem {
  item_id: string;
  label: string;
  subsystem: string;
}

/**
 * Subsystems fed by an iControl REST request - `label` is the F5Endpoints id or, for
 * per-item sub-resources, the request path. Objects of most subsystems are built from
 * the `.../stats` endpoints, the plain list endpoints add their configuration.
 */
export function endpointSubsystems(label: string): string[] {
  if (label.startsWith('/mgmt/tm/ltm/pool/')) return ['poolmember'];
  if (label.startsWith('/mgmt/tm/net/vlan/')) return ['vlan'];
  switch (label) {
    case 'nodeList':
    case 'nodeStats':
      return ['node'];
    case 'poolList':
      return ['pool', 'poolmember'];
    case 'poolStats':
      return ['pool'];
    case 'virtualServerList':
    case 'virtualServerStats':
      return ['virtualserver'];
    case 'virtualAddressList':
      return ['virtualaddress'];
    case 'interfaceList':
    case 'interfaceStats':
      return ['physical'];
    case 'trunkList':
      return ['portchannel', 'physical'];
    case 'trunkStats':
      return ['portchannel'];
    case 'vlanList':
    case 'vlanStats':
    case 'selfList':
      return ['vlan'];
    case 'cpu':
      return ['device', 'cpucore'];
    default:
      // version, memory, performanceConnections, performanceThroughput (+ *Legacy), cmDevice, syncStatus
      return ['device'];
  }
}

/** Requests whose cumulative counters feed rates (CounterStateManager). */
export function isCounterSource(label: string): boolean {
  return label.endsWith('/members/stats')
    || ['nodeStats', 'poolStats', 'virtualServerStats', 'interfaceStats', 'trunkStats', 'vlanStats'].includes(label);
}

/**
 * `connection` + `data` health rows after a successful run: data is `warning` for objects
 * whose requests failed. Objects missing from this run (their stats request failed) but
 * known from the previous run get `data: unknown`, so they don't silently go stale.
 */
export function availabilityRows(
  architecture: ArchitectureNode[],
  previousItems: F5SavedSubItem[] | undefined,
  failed: string[],
): HealthStatusItem[] {
  const failuresBySubsystem = new Map<string, string[]>();
  for (const label of failed) {
    for (const subsystem of endpointSubsystems(label)) {
      failuresBySubsystem.set(subsystem, [...(failuresBySubsystem.get(subsystem) || []), label]);
    }
  }
  const reason = (subsystem: string): string => {
    // The device row reports every failed request, objects only their own.
    const labels = subsystem === 'device' ? failed : failuresBySubsystem.get(subsystem) || [];
    if (!labels.length) return '';
    const shown = labels.slice(0, 10).join(', ');
    return `Failed iControl REST requests: ${shown}${labels.length > 10 ? ` (+${labels.length - 10} more)` : ''}`;
  };

  const rows: HealthStatusItem[] = [];
  const present = new Set<string>();
  for (const node of architecture) {
    present.add(node.item_id);
    const data = reason(String(node.subsystem));
    rows.push({ item_id: node.item_id, label: node.label, type: 'connection', status: 'ok', data: '' });
    rows.push({ item_id: node.item_id, label: node.label, type: 'data', status: data ? 'warning' : 'ok', data });
  }
  for (const item of previousItems || []) {
    if (present.has(item.item_id)) continue;
    const data = reason(item.subsystem);
    if (!data) continue; // really gone from the BIG-IP
    rows.push({ item_id: item.item_id, label: item.label, type: 'data', status: 'unknown', data });
  }
  return rows;
}

/** Rows for every known object when the run failed (no connection or nothing saved). */
export function failureRows(items: F5SavedSubItem[] | undefined, reason: string, connectionOk: boolean): HealthStatusItem[] {
  return (items || []).flatMap(item => [
    { item_id: item.item_id, label: item.label, type: 'connection', status: connectionOk ? 'ok' : 'error', data: connectionOk ? '' : reason },
    { item_id: item.item_id, label: item.label, type: 'data', status: 'unknown', data: reason },
  ] as HealthStatusItem[]);
}
