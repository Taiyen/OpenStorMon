import type { FortigateInterface, FortigateInterfaceConfig } from '../Types';

export function cmdbInterfaceKey(vdom: string | undefined, name: string): string {
  return `${vdom || 'root'}:${name}`;
}

/** WAN/modem name heuristic used when CMDB is unavailable. */
export function isWanNameFallback(name: string): boolean {
  const n = name.toLowerCase().replace(/^\(|\)$/g, '').trim();
  if (!n) return false;
  if (n.startsWith('wan')) return true;
  if (n === 'modem') return true;
  return false;
}

/**
 * Build the set of LAG/redundant member port names. CMDB `member[]` is
 * preferred; monitor `aggregate_member[]` is the fallback per exporter MD.
 */
export function buildMemberNames(
  interfaces: FortigateInterface[],
  cmdbByKey: Map<string, FortigateInterfaceConfig>,
): Set<string> {
  const names = new Set<string>();

  for (const cfg of cmdbByKey.values()) {
    const type = (cfg.type || '').toLowerCase();
    if (type !== 'aggregate' && type !== 'redundant') continue;
    for (const member of cfg.member || []) {
      const n = member.interface_name?.trim();
      if (n) names.add(n);
    }
  }

  for (const iface of interfaces) {
    for (const member of iface.aggregate_member || []) {
      if (member?.trim()) names.add(member.trim());
    }
  }

  return names;
}

export interface InterfaceTrafficMeta {
  interface_type: string;
  interface_role: string;
  dedicated_to: string;
  is_mgmt_port: string;
  is_aggregate_parent: string;
  is_aggregate_member: string;
  graph_traffic: string;
  fortilink: string;
  aggregate_mode: string;
  aggregate_members: string;
}

export function computeInterfaceTrafficMeta(
  iface: FortigateInterface,
  cmdb: FortigateInterfaceConfig | undefined,
  memberNames: Set<string>,
  cmdbAvailable: boolean,
): InterfaceTrafficMeta {
  const name = iface.name || '';
  const type = (cmdb?.type || '').toLowerCase();
  const role = (cmdb?.role || '').toLowerCase();
  const dedicatedTo = cmdb?.dedicated_to || '';
  const fortilink = cmdb?.fortilink || '';
  const isMember = memberNames.has(name);
  const isParent = type === 'aggregate' || type === 'redundant';
  const aggregateMode = iface.aggregate || cmdb?.aggregate_type || '';
  const membersList = cmdb?.member?.map(m => m.interface_name).filter(Boolean).join(',')
    || (iface.aggregate_member || []).join(',');

  const graphTraffic = computeGraphTraffic(iface, cmdb, memberNames, cmdbAvailable);

  return {
    interface_type: type,
    interface_role: role,
    dedicated_to: dedicatedTo,
    is_mgmt_port: dedicatedTo.toLowerCase() === 'management' ? '1' : '0',
    is_aggregate_parent: isParent ? '1' : '0',
    is_aggregate_member: isMember ? '1' : '0',
    graph_traffic: graphTraffic ? '1' : '0',
    fortilink,
    aggregate_mode: aggregateMode,
    aggregate_members: membersList,
  };
}

function computeGraphTraffic(
  iface: FortigateInterface,
  cmdb: FortigateInterfaceConfig | undefined,
  memberNames: Set<string>,
  cmdbAvailable: boolean,
): boolean {
  const name = iface.name || '';
  if (memberNames.has(name)) return false;

  if (cmdbAvailable && cmdb) {
    const type = (cmdb.type || '').toLowerCase();
    const role = (cmdb.role || '').toLowerCase();
    const dedicatedTo = (cmdb.dedicated_to || '').toLowerCase();
    const fortilink = (cmdb.fortilink || '').toLowerCase();

    if (dedicatedTo === 'management') return false;
    if (type === 'loopback' || type === 'vdom-link') return false;
    if (type === 'ssl') return false;
    if (fortilink === 'enable' && type !== 'aggregate') return false;
    if (role === 'lan' && type === 'physical' && /^internal\d+$/i.test(name)) return false;

    if (type === 'aggregate' || type === 'redundant') return true;
    if (role === 'wan' || role === 'dmz') return true;
    if (!role || role === 'undefined') return isWanNameFallback(name);
    return false;
  }

  return isWanNameFallback(name);
}
