import { BadRequestException } from '@nestjs/common';
import { BlockList, isIP } from 'node:net';
import { getDataSource } from '../../../config/dataSource';
import { ItemIp } from '../../../entity/itemIp.entity';

export type IpSearch = { op: 'eq' | 'prefix' | 'suffix' | 'contains' | 'range' | 'subnet'; value?: string; from?: string; to?: string; cidr?: string };
export type IpSearchInput = { ip?: string; ip_op?: string; ip_from?: string; ip_to?: string; ip_cidr?: string };

/** Opt-in only. Bare ip= retains the existing public text-search contract. */
export function parseIpSearch(input: IpSearchInput): IpSearch | undefined {
  const fail = (message: string): never => { throw new BadRequestException(message); };
  for (const value of Object.values(input)) {
    if (value !== undefined && typeof value !== 'string') fail('IP search parameters must be strings');
  }
  if (input.ip_op === undefined) {
    if (input.ip_from !== undefined || input.ip_to !== undefined || input.ip_cidr !== undefined) fail('IP bounds and subnet need ip_op');
    return undefined;
  }
  const op = input.ip_op.trim().toLowerCase() as IpSearch['op'];
  if (!['eq', 'prefix', 'suffix', 'contains', 'range', 'subnet'].includes(op)) fail('Unsupported ip_op');
  if (op === 'range') {
    const from = input.ip_from?.trim(), to = input.ip_to?.trim();
    const family = isIP(from ?? '');
    if (!family || family !== isIP(to ?? '') || input.ip_cidr !== undefined) fail('IP range needs two complete addresses of the same family');
    try { new BlockList().addRange(from, to, family === 4 ? 'ipv4' : 'ipv6'); }
    catch { fail('IP range lower bound must not exceed its upper bound'); }
    return { op, from, to };
  }
  if (input.ip_from !== undefined || input.ip_to !== undefined) fail('IP bounds require ip_op=range');
  if (op === 'subnet') {
    const cidr = input.ip_cidr?.trim() ?? '';
    const [address, prefix, extra] = cidr.split('/');
    const family = isIP(address);
    if (!family || extra !== undefined || !/^\d+$/.test(prefix ?? '') || Number(prefix) > (family === 4 ? 32 : 128)) fail('Invalid IP subnet');
    return { op, cidr };
  }
  if (input.ip_cidr !== undefined) fail('ip_cidr requires ip_op=subnet');
  const value = input.ip?.trim();
  if (!value || !/^[0-9a-f:.]+$/i.test(value)) fail('IP search needs an address or address fragment');
  if (op === 'eq' && !isIP(value)) fail('IP equality needs a complete address');
  return { op, value };
}

/** PostgreSQL inet performs address comparisons, never lexical ordering of dotted strings. */
export function ipPredicate(filter: IpSearch): { sql: string; params: Record<string, string> } {
  if (filter.op === 'range') return { sql: 'ip.ip >= CAST(:ip_from AS inet) AND ip.ip <= CAST(:ip_to AS inet)', params: { ip_from: filter.from, ip_to: filter.to } };
  if (filter.op === 'subnet') return { sql: 'ip.ip <<= CAST(:ip_cidr AS inet)', params: { ip_cidr: filter.cidr } };
  if (filter.op === 'eq') return { sql: 'ip.ip = CAST(:ip_value AS inet)', params: { ip_value: filter.value } };
  const pattern = (filter.op === 'prefix' ? '' : '%') + filter.value + (filter.op === 'suffix' ? '' : '%');
  return { sql: 'host(ip.ip) ILIKE :ip_pattern', params: { ip_pattern: pattern } };
}

/** Match before paging. The controller intersects these IDs with scope and caller ACL before exposing them. */
export async function searchIpAddresses(filter: IpSearch): Promise<Map<string, string[]>> {
  const { sql, params } = ipPredicate(filter);
  const rows = await getDataSource().getRepository(ItemIp).createQueryBuilder('ip')
    .leftJoin('ip._item', 'item').leftJoin('item.agent_host', 'agent_host')
    .select('COALESCE(agent_host.item_id, ip.item_id)', 'item_id')
    .addSelect('host(ip.ip)', 'address').where(sql, params)
    .getRawMany<{ item_id: string; address: string }>();
  const found = new Map<string, string[]>();
  for (const row of rows) {
    const addresses = found.get(row.item_id) ?? [];
    if (!addresses.includes(row.address)) addresses.push(row.address);
    found.set(row.item_id, addresses);
  }
  return found;
}
