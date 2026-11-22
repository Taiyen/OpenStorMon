jest.mock('../../../config/dataSource', () => ({ getDataSource: () => ({ query: jest.fn() }) }));

import { ChangeFilter, ChangeSql } from './configuration-changes.query';

const FILTER: ChangeFilter = {
  own: ['vm-1', "x'); DROP TABLE item_property_changes; --"],
  agents: ['lnx-1'],
  agentProperties: ['version', 'OS'],
  start: '2026-07-31T22:00:00.000Z',
  end: '2026-08-31T22:00:00.000Z',
  asOf: '2026-09-24T08:00:00.123456Z',
  kinds: ['property_changed', 'item_created', 'item_deleted'],
};

describe('ChangeSql', () => {
  it('sends every value as a parameter, never inside the SQL', () => {
    const { sql, params } = ChangeSql.groups(FILTER);

    expect(sql).not.toContain('vm-1');
    expect(sql).not.toContain('DROP');
    expect(params).toContainEqual(FILTER.own);
    expect(params).toContain(FILTER.start);
  });

  it('reads a half-open window that stops at the instant the read is pinned to', () => {
    const { sql } = ChangeSql.groups(FILTER);

    expect(sql).toContain('ipc."timestamp" >= $1::timestamptz');
    expect(sql).toContain('ipc."timestamp" < LEAST($2::timestamptz, $3::timestamptz)');
  });

  it("reads only an OS agent's own properties that belong to its object", () => {
    const { sql, params } = ChangeSql.groups(FILTER);

    expect(sql).toMatch(/ipc\.item_id = ANY\(\$5::varchar\[\]\) AND ipc\.property_name = ANY\(\$6::varchar\[\]\)/);
    expect(params[4]).toEqual(['lnx-1']);
    expect(params[5]).toEqual(['version', 'OS']);
    expect(ChangeSql.groups({ ...FILTER, agents: [] }).sql).not.toContain('AND ipc.property_name = ANY(');
  });

  it('asks for a property change by its key, and for creation and deletion by their own rows', () => {
    const only = ChangeSql.groups({ ...FILTER, properties: ['memory'], kinds: ['property_changed'] });
    expect(only.params).toContainEqual(['memory']);
    expect(only.params).not.toContain('Item Created');

    const every = ChangeSql.groups(FILTER);
    expect(every.params).toContainEqual(['Item Created', 'Item Deleted']);
    expect(every.sql).toContain('<> ALL(');
  });

  it('pages events on the whole key of a row at the precision the database keeps', () => {
    const { sql, params } = ChangeSql.events(FILTER, { at: '2026-08-31T21:58:09.628123Z', item_id: 'vm-1', property: 'memory' }, 101);

    expect(sql).toContain('(ipc."timestamp", ipc.item_id, ipc.property_name) < (');
    expect(sql).toContain('ORDER BY ipc."timestamp" DESC, ipc.item_id DESC, ipc.property_name DESC');
    expect(sql).toContain(`to_char(ipc."timestamp" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);
    expect(params.slice(-4)).toEqual(['2026-08-31T21:58:09.628123Z', 'vm-1', 'memory', 101]);
  });
});
