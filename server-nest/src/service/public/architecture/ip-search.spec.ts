jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../../entity/itemIp.entity', () => ({ ItemIp: class {} }));
import { parseIpSearch, ipPredicate } from './ip-search';

describe('opt-in public IP operations', () => {
  it('bare ip keeps the legacy route', () => {
    expect(parseIpSearch({ ip: '10.22' })).toBeUndefined();
    expect(parseIpSearch({})).toBeUndefined();
  });
  it.each(['eq', 'prefix', 'suffix', 'contains'] as const)('accepts %s without changing the literal', op => {
    const f = parseIpSearch({ ip_op: op, ip: '10.22.111.22' });
    expect(f).toEqual({ op, value: '10.22.111.22' });
    expect(ipPredicate(f).params).toBeDefined();
  });
  it.each([
    { ip_op: 'range', ip_from: '10.0.0.2', ip_to: '10.0.0.10' },
    { ip_op: 'range', ip_from: '2001:db8::2', ip_to: '2001:db8::10' },
    { ip_op: 'subnet', ip_cidr: '10.22.111.1/24' },
    { ip_op: 'subnet', ip_cidr: '2001:db8::/64' },
  ])('uses numeric IP comparisons for $ip_op', input => {
    expect(ipPredicate(parseIpSearch(input)).sql).toContain('inet');
  });
  it.each([
    { ip_op: 'eq', ip: '10.22' },
    { ip_op: 'range', ip_from: '10.0.0.10', ip_to: '10.0.0.2' },
    { ip_op: 'range', ip_from: '10.0.0.2', ip_to: '2001:db8::2' },
    { ip_op: 'range', ip_from: '10.22', ip_to: '10.23' },
    { ip_op: 'range', ip_from: '10.0.0.2' },
    { ip_op: 'subnet', ip_cidr: '10.0.0.0/33' },
    { ip_op: 'subnet', ip_cidr: '2001:db8::/129' },
    { ip_op: 'subnet', ip_cidr: '10.0.0.0/-1' },
    { ip_op: 'prefix', ip: '%' },
    { ip_op: 'suffix', ip: "'; SELECT 1" },
    { ip_op: 'not_contains', ip: '10.22' },
    { ip_from: '10.0.0.1', ip_to: '10.0.0.2' },
  ])('rejects invalid input before any query: %j', input => {
    expect(() => parseIpSearch(input)).toThrow();
  });
});

// Optional read-only PostgreSQL check: literal CTE rows, no tables or writes.
const pgTest = process.env.IP_TEST_DATABASE ? test : test.skip;
pgTest('PostgreSQL evaluates boundaries, octets, multiple addresses and IPv6 correctly', async () => {
  const { Client } = require('pg');
  const client = new Client({ connectionString: process.env.IP_TEST_DATABASE });
  await client.connect();
  try {
    const addresses = ['10.22.111.21', '10.22.111.22', '10.22.111.55', '10.22.111.56', '110.22.111.22', '10.22.112.1', '10.22.111.4', '10.22.111.48', '2001:db8::2', '2001:db8::10'];
    const cases = [
      [{ ip_op: 'range', ip_from: '10.22.111.22', ip_to: '10.22.111.55' }, ['10.22.111.22', '10.22.111.55', '10.22.111.48']],
      [{ ip_op: 'prefix', ip: '10.22' }, addresses.filter(x => x.startsWith('10.22'))],
      [{ ip_op: 'contains', ip: '10.22' }, addresses.filter(x => x.includes('10.22'))],
      [{ ip_op: 'suffix', ip: '.22' }, addresses.filter(x => x.endsWith('.22'))],
      [{ ip_op: 'eq', ip: '10.22.111.4' }, ['10.22.111.4']],
      [{ ip_op: 'subnet', ip_cidr: '10.22.111.0/24' }, addresses.filter(x => x.startsWith('10.22.111.'))],
      [{ ip_op: 'range', ip_from: '10.22.111.55', ip_to: '10.22.112.1' }, ['10.22.111.55', '10.22.111.56', '10.22.112.1']],
      [{ ip_op: 'range', ip_from: '2001:db8::2', ip_to: '2001:db8::10' }, ['2001:db8::2', '2001:db8::10']],
    ] as const;
    for (const [input, expected] of cases) {
      const predicate = ipPredicate(parseIpSearch(input));
      const values: unknown[] = [addresses];
      let sql = predicate.sql;
      for (const [key, value] of Object.entries(predicate.params)) {
        values.push(value); sql = sql.replace(':' + key, '$' + values.length);
      }
      const r = await client.query(`SELECT host(ip.ip) AS address FROM (SELECT unnest($1::inet[]) AS ip) ip WHERE ${sql}`, values);
      expect(r.rows.map(r => r.address).sort()).toEqual([...expected].sort());
    }
  } finally { await client.end(); }
});
