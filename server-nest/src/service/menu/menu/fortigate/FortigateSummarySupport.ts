import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';

/** Ephemeral SSL VPN session rows under vpntunnel (hidden from VPN Tunnel menu). */
export function isFortigateSslVpnItem(item: ObjectItem): boolean {
  if (item.item_id.includes('_vpntunnel_ssl_')) return true;
  return item.properties?.some(p => p.property_name === 'type' && p.property_value === 'ssl') ?? false;
}

/** WAN / uplink interfaces only — internal LAN ports belong under FortiSwitch. */
export function isFortigateWanInterfaceLabel(label: string): boolean {
  const n = label.toLowerCase().replace(/^\(|\)$/g, '').trim();
  if (!n) return false;
  if (n.startsWith('wan')) return true;
  if (n === 'modem') return true;
  return false;
}

/**
 * Whether a FortiGate physical port should appear in the Port menu.
 * Uses CMDB-derived `graph_traffic` when present; falls back to WAN name
 * heuristic for legacy rows or when cmdb/system/interface is unavailable.
 */
export function isFortigateGraphTrafficPort(item: ObjectItem): boolean {
  const props = propsMap(item.properties);
  if (props.graph_traffic === '1') return true;
  if (props.graph_traffic === '0') return false;
  return isFortigateWanInterfaceLabel(item.label);
}

export function propsMap(properties: ItemProperty[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of properties || []) {
    out[p.property_name] = p.property_value;
  }
  return out;
}

export type StatusSeverity = 'ok' | 'warning' | 'error';

export interface FortigateStatusRow {
  area: string;
  name: string;
  state: string;
  detail: string;
  severity: StatusSeverity;
  sortOrder: number;
  item?: ObjectItem;
}

export function compareStatusRows(a: FortigateStatusRow, b: FortigateStatusRow): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

function normState(value: string | undefined): string {
  return (value || '').trim().toLowerCase();
}

export function sdwanSeverity(status: string | undefined): StatusSeverity {
  const s = normState(status);
  if (!s || s === 'up' || s === 'alive' || s === 'ready') return 'ok';
  if (s === 'down' || s === 'dead') return 'error';
  return 'warning';
}

export function linkSeverity(status: string | undefined): StatusSeverity {
  const s = normState(status);
  if (!s || s === 'up' || s === 'alive') return 'ok';
  if (s === 'down' || s === 'dead') return 'error';
  return 'warning';
}

export function vpnSeverity(status: string | undefined): StatusSeverity {
  const s = normState(status);
  if (!s || s === 'up' || s === 'alive') return 'ok';
  if (s === 'down' || s === 'dead') return 'error';
  return 'warning';
}

export function bgpSeverity(state: string | undefined): StatusSeverity {
  const s = normState(state);
  if (!s) return 'warning';
  if (s === 'established' || s === '6') return 'ok';
  if (s === 'idle' || s === 'active' || s === 'connect' || s === 'opensent' || s === 'openconfirm') {
    return 'warning';
  }
  return 'error';
}

export function ospfSeverity(state: string | undefined): StatusSeverity {
  const s = normState(state);
  if (!s) return 'warning';
  if (s === 'full' || s === '8') return 'ok';
  if (s === 'down' || s === '1') return 'error';
  return 'warning';
}

export function severitySortOrder(severity: StatusSeverity): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}

export function haRoleLabel(props: Record<string, string>): string {
  if (props.is_root_master === 'true' || props.is_root_master === '1') return 'PRIMARY';
  if (props.is_manage_master === 'true' || props.is_manage_master === '1') return 'PRIMARY';
  return 'SECONDARY';
}
