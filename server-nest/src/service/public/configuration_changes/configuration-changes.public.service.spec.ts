const mockItems: Record<string, { item_id: string; label: string; hw_type: string; subsystem: string; deletedAt?: Date }> = {};
const mockRows: { item_id: string; property_name: string; old_value: string | null; new_value: string | null; at: string }[] = [];
const mockMappings: { item_id: string; agent_id: string }[] = [];
const mockForeign = new Set<string>();
const mockSettings: Record<string, string> = {};
const mockSql: string[] = [];
const MOCK_AS_OF = '2026-09-24T08:00:00.000000Z';

jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({
    getRepository: (entity: { name?: string }) => ({
      find: async (options: { where?: Record<string, unknown> }) => {
        if (entity?.name === 'HwType') {
          return [{ hw_type: 'vmware', class: 'virtualization' }, { hw_type: 'power', class: 'virtualization' }];
        }
        const where = options.where ?? {};
        const wanted = (key: string) => {
          const held = where[key] as { value?: unknown } | string | undefined;
          return held === undefined ? undefined : typeof held === 'object' && held !== null && 'value' in held ? held.value : held;
        };
        return Object.values(mockItems).filter((item) => {
          const ids = wanted('item_id') as string[] | undefined;
          const hwType = wanted('hw_type');
          const subsystem = wanted('subsystem');
          return (!ids || ids.includes(item.item_id))
            && (hwType === undefined || (Array.isArray(hwType) ? hwType.includes(item.hw_type) : hwType === item.hw_type))
            && (subsystem === undefined || subsystem === item.subsystem);
        }).map((item) => ({ ...item, parents: [], hw_type_entity: { class: 'virtualization' } }));
      },
    }),
  }),
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: {
    // like NG: a caller without full access is rated on live objects only
    filterItems: jest.fn(async (groups: number[], ids: string[]) => (groups.includes(1)
      ? ids : ids.filter((id) => !mockForeign.has(id) && !mockItems[id]?.deletedAt))),
    isEverythingGranted: (groups: number[]) => groups.includes(1),
  },
}));
jest.mock('../../configuration/ConfigurationDetection', () => ({
  ConfigurationDetection: {
    getProperties: () => ({
      vmware: { vm: { memory: { label: 'Memory', unit: 'bytes', detection: true }, vcpu: { label: 'vCPU', detection: true } } },
      linux: { server: { version: { label: 'Agent version', detection: true }, OS: { label: 'OS', detection: true }, ip_address: { label: 'IP Address', detection: true } } },
    }),
  },
}));
jest.mock('../../configuration/Settings', () => ({ Settings: { get: async () => ({ ...mockSettings }) } }));
jest.mock('../../metrics/Definitions', () => ({
  getParentPerItem: () => ({}),
  addRootParent: (items: unknown[]) => items,
  ObjectItemToArchItem: (items: unknown[]) => items,
}));
jest.mock('../../custom_group/ItemGroupWrapper', () => ({ ItemGroupWrapper: {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: {
    for: async () => ({
      displayOf: (keys: { item_id: string; hw_type: string; subsystem: string }) => ({
        class: 'virtualization', class_label: 'Server', hw_type_label: keys.hw_type === 'vmware' ? 'VMware' : keys.hw_type,
        subsystem_label: 'VM', ui_path: `/virtualization/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}`,
      }),
    }),
  },
}));
jest.mock('./configuration-changes.query', () => {
  const MARKERS = ['Item Created', 'Item Deleted'];
  // epoch microseconds of an ISO time with 0-6 fraction digits, as the database compares them
  const us = (iso: string) => {
    const [base, fraction = ''] = iso.replace('Z', '').split('.');
    return BigInt(Date.parse(`${base}Z`)) * 1000n + BigInt(fraction.padEnd(6, '0').slice(0, 6));
  };
  const kept = (filter: any) => mockRows.filter((row) => {
    const end = us(filter.end) < us(filter.asOf) ? us(filter.end) : us(filter.asOf);
    const whose = filter.own.includes(row.item_id) || (filter.agents.includes(row.item_id) && filter.agentProperties.includes(row.property_name));
    const kind = (filter.kinds.includes('property_changed') && (filter.properties ? filter.properties.includes(row.property_name) : !MARKERS.includes(row.property_name)))
      || (filter.kinds.includes('item_created') && row.property_name === 'Item Created')
      || (filter.kinds.includes('item_deleted') && row.property_name === 'Item Deleted');
    return whose && kind && us(row.at) >= us(filter.start) && us(row.at) < end;
  });
  const later = (a: any, b: any) => (us(a.at) !== us(b.at) ? us(a.at) > us(b.at)
    : a.item_id !== b.item_id ? a.item_id > b.item_id : a.property_name > b.property_name);
  return {
    ChangeSql: {
      groups: (filter: any) => ({ sql: 'groups', params: [filter] }),
      events: (filter: any, after: any, limit: number) => ({ sql: 'events', params: [filter, after, limit] }),
      agentMappings: (ids: string[]) => ({ sql: 'mappings', params: [ids] }),
      clock: () => ({ sql: 'clock', params: [] }),
    },
    runSql: async (query: { sql: string; params: any[] }) => {
      mockSql.push(query.sql);
      if (query.sql === 'clock') {
        const times = mockRows.map((row) => row.at).sort((a, b) => (us(a) < us(b) ? -1 : 1));
        return [{ records_begin_at: times[0] ?? null, as_of: MOCK_AS_OF }];
      }
      if (query.sql === 'mappings') {
        return mockMappings.filter((one) => query.params[0].includes(one.item_id));
      }
      if (query.sql === 'groups') {
        const groups = new Map<string, any>();
        for (const row of kept(query.params[0])) {
          const key = `${row.item_id}|${row.property_name}`;
          const held = groups.get(key) ?? { item_id: row.item_id, property_name: row.property_name, n: 0, first_at: row.at, last_at: row.at };
          held.n += 1;
          held.first_at = us(row.at) < us(held.first_at) ? row.at : held.first_at;
          held.last_at = us(row.at) > us(held.last_at) ? row.at : held.last_at;
          groups.set(key, held);
        }
        return Array.from(groups.values());
      }
      const [filter, after, limit] = query.params;
      const ordered = kept(filter).sort((a, b) => (later(a, b) ? -1 : 1));
      const rest = after ? ordered.filter((row) => later({ at: after.at, item_id: after.item_id, property_name: after.property }, row)) : ordered;
      return rest.slice(0, limit).map((row) => ({ item_id: row.item_id, property_name: row.property_name, old_value: row.old_value, new_value: row.new_value, detected_at: row.at }));
    },
  };
});

import { ConfigurationChangesPublicService } from './configuration-changes.public.service';
import { CHANGES_BODY_SCHEMA } from './configuration-changes.public.controller';
import { trackedValueText } from '../../configuration/configurationChanges.service';
import { UnitUtil } from '@common/util/UnitUtil';

const ADMIN = { user_id: 1, group_ids: [1] };
const USER = { user_id: 7, group_ids: [5] };
// last month for someone in Europe/Prague on 24 Sep 2026: [Aug 1 00:00, Sep 1 00:00) local time
const AUG_START = Date.UTC(2026, 6, 31, 22);
const AUG_END = Date.UTC(2026, 7, 31, 22);
const VMS = { subject: { hw_type: 'vmware', subsystem: 'vm' } };
const LAST_MONTH = { start: AUG_START, end: AUG_END };

function item(item_id: string, label: string, hw_type = 'vmware', subsystem = 'vm', deleted = false) {
  mockItems[item_id] = { item_id, label, hw_type, subsystem, ...(deleted ? { deletedAt: new Date(Date.UTC(2026, 7, 20)) } : {}) };
}

function change(item_id: string, property_name: string, at: string, old_value: string | null = '1', new_value: string | null = '2') {
  mockRows.push({ item_id, property_name, old_value, new_value, at });
}

function service() {
  return new ConfigurationChangesPublicService({ validateSubject: async (subject: unknown) => subject } as never);
}

async function allPages(caller: typeof ADMIN, body: Record<string, unknown>) {
  const pages = [];
  let cursor: string | undefined;
  do {
    const page = await service().query(caller, { ...LAST_MONTH, ...body, ...(cursor ? { cursor } : {}) } as never);
    pages.push(page);
    cursor = page.next_cursor ?? undefined;
  } while (cursor && pages.length < 50);
  return pages;
}

beforeEach(() => {
  for (const key of Object.keys(mockItems)) {
    delete mockItems[key];
  }
  mockRows.length = 0;
  mockMappings.length = 0;
  mockForeign.clear();
  mockSql.length = 0;
  for (const key of Object.keys(mockSettings)) {
    delete mockSettings[key];
  }
  item('vm-1', 'app01');
  item('vm-2', 'app02');
  item('vm-3', 'old01', 'vmware', 'vm', true);
  item('vm-9', 'secret01');
  item('lnx-1', 'app01-os', 'linux', 'server');
  mockForeign.add('vm-9');
  mockMappings.push({ item_id: 'vm-1', agent_id: 'lnx-1' });
  change('vm-1', 'memory', '2026-08-31T21:58:09.628123Z', '4294967296', '8589934592');
  change('vm-1', 'vcpu', '2026-08-31T21:58:09.628123Z', '2', '4');
  change('vm-2', 'memory', '2026-08-31T21:58:09.628123Z');
  change('vm-2', 'memory', '2026-08-31T21:58:09.628124Z', '2', '3');
  change('vm-2', 'Item Created', '2026-08-10T11:05:05.812000Z', '', '');
  change('vm-3', 'Item Deleted', '2026-08-20T00:00:00.000000Z', '', '');
  change('vm-9', 'memory', '2026-08-15T00:00:00.000000Z');
  change('lnx-1', 'version', '2026-08-15T10:00:00.000000Z', '7.1', '7.2');
  change('lnx-1', 'ip_address', '2026-08-15T10:00:00.000000Z', 'a', 'b');
  // on the bounds of the window: the start is in it, the end is not
  change('vm-2', 'vcpu', '2026-07-31T22:00:00.000000Z', '1', '2');
  change('vm-1', 'memory', '2026-08-31T22:00:00.000000Z', '8', '9');
});

describe('ConfigurationChangesPublicService: whose changes', () => {
  it('lists each object with changes once, its events counted apart from the objects', async () => {
    const answer = await service().query(ADMIN, { ...VMS, ...LAST_MONTH });

    const rows = answer.items as any[];
    expect(rows.map((row) => [row.label, row.events])).toEqual([['app02', 4], ['app01', 3], ['old01', 1], ['secret01', 1]]);
    expect(answer.totals).toEqual({ events: 9, objects: 4 });
    expect(answer.scope_objects).toBe(4);
    expect(answer.window).toEqual({ start: '2026-07-31T22:00:00.000Z', end: '2026-08-31T22:00:00.000Z', start_ms: AUG_START, end_ms: AUG_END, bounds: '[start, end)' });
    const app02 = rows[0];
    expect([app02.property_changes, app02.created_events, app02.last_detected_at]).toEqual([3, 1, '2026-08-31T21:58:09.628124Z']);
  });

  it('shows a caller without full access only what its ACL grants, in the rows and in every count', async () => {
    const answer = await service().query(USER, { ...VMS, ...LAST_MONTH });

    expect((answer.items as any[]).map((row) => row.label)).toEqual(['app02', 'app01']);
    expect(answer.totals).toEqual({ events: 7, objects: 2 });
    expect(answer.scope_objects).toBe(2);
    expect(answer.history.deleted_objects).toBe('not_rated');
    const events = await allPages(USER, { ...VMS, view: 'events', limit: 2 });
    expect(events.flatMap((page) => page.items as any[]).some((row) => row.item_id === 'vm-9')).toBe(false);
  });

  it('refuses a foreign id exactly like an unknown one', async () => {
    await expect(service().query(USER, { item_ids: ['vm-9'], ...LAST_MONTH })).rejects.toThrow('Item not visible');
    await expect(service().query(USER, { item_ids: ['vm-404'], ...LAST_MONTH })).rejects.toThrow('Item not visible');
    await expect(service().query(USER, { item_ids: ['vm-1', 'vm-9'], ...LAST_MONTH })).rejects.toThrow('Item not visible');
  });

  it('keeps a deleted object for a caller NG lets see it, marked deleted and without a page link', async () => {
    const answer = await service().query(ADMIN, { item_ids: ['vm-3'], ...LAST_MONTH, view: 'events' });

    const [deleted] = answer.items as any[];
    expect([deleted.label, deleted.event_kind, deleted.deleted, deleted.ui_path]).toEqual(['old01', 'item_deleted', true, null]);
    expect([deleted.property, deleted.old_value, deleted.new_value]).toEqual([null, null, null]);
    expect(answer.history.deleted_objects).toBe('included');
  });

  it("gives an object its OS agent's version change and none of the agent's own properties", async () => {
    const answer = await service().query(ADMIN, { item_ids: ['vm-1'], ...LAST_MONTH, view: 'events' });

    const rows = answer.items as any[];
    expect(rows.map((row) => [row.item_id, row.property, row.via_os_agent])).toEqual([
      ['vm-1', 'vcpu', false], ['vm-1', 'memory', false], ['vm-1', 'version', true]]);
    expect(rows[2].property_label).toBe('Agent version');
  });

  it('leaves out an agent shared by two objects of the scope rather than guess whose it is', async () => {
    mockMappings.push({ item_id: 'vm-2', agent_id: 'lnx-1' });

    const answer = await service().query(ADMIN, { ...VMS, ...LAST_MONTH, view: 'events', limit: 100 });

    expect((answer.items as any[]).some((row) => row.via_os_agent)).toBe(false);
  });

  it('reads every object the caller may see for all, an OS agent of that set keeping its own changes', async () => {
    const answer = await service().query(USER, { all: true, ...LAST_MONTH, view: 'events', limit: 100 });

    const rows = answer.items as any[];
    expect(rows.some((row) => row.item_id === 'vm-9')).toBe(false);
    expect(rows.filter((row) => row.item_id === 'lnx-1').map((row) => [row.property, row.via_os_agent]))
      .toEqual([['version', false], ['ip_address', false]]);
    expect(answer.scope_objects).toBe(3);
  });

  it('reads a class by the platforms NG files under it', async () => {
    const answer = await service().query(ADMIN, { subject: { class: 'virtualization' }, ...LAST_MONTH });

    expect((answer.items as any[]).map((row) => row.label)).toEqual(['app02', 'app01', 'old01', 'secret01']);
    expect(answer.scope_objects).toBe(4);
  });

  it('reads nothing when nothing of the scope is visible', async () => {
    mockForeign.add('vm-1').add('vm-2');
    mockItems['vm-3'].deletedAt = new Date();

    const answer = await service().query(USER, { ...VMS, ...LAST_MONTH });

    expect(answer.totals).toEqual({ events: 0, objects: 0 });
    expect(answer.scope_objects).toBe(0);
    expect(mockSql).not.toContain('groups');
  });
});

describe('ConfigurationChangesPublicService: window, paging, values', () => {
  it('reads [start, end): a change at the start counts, one at the end does not', async () => {
    const answer = await service().query(ADMIN, { item_ids: ['vm-1', 'vm-2'], ...LAST_MONTH, view: 'events', limit: 100 });

    const times = (answer.items as any[]).map((row) => row.detected_at);
    expect(times).toContain('2026-07-31T22:00:00.000000Z');
    expect(times).not.toContain('2026-08-31T22:00:00.000000Z');
  });

  it('pages events that share one instant without repeating or missing one, the totals the same on every page', async () => {
    const whole = await service().query(ADMIN, { ...VMS, ...LAST_MONTH, view: 'events', limit: 100 });
    const pages = await allPages(ADMIN, { ...VMS, view: 'events', limit: 2 });

    const paged = pages.flatMap((page) => (page.items as any[]).map((row) => row.event_id));
    expect(paged).toEqual((whole.items as any[]).map((row) => row.event_id));
    expect(new Set(paged).size).toBe(paged.length);
    expect(pages.every((page) => page.totals.events === whole.totals.events && page.as_of === MOCK_AS_OF)).toBe(true);
    expect(pages[pages.length - 1].has_more).toBe(false);
  });

  it('pages the objects view by object, never by event', async () => {
    const pages = await allPages(ADMIN, { ...VMS, limit: 1 });

    expect(pages.map((page) => (page.items as any[])[0].label)).toEqual(['app02', 'app01', 'old01', 'secret01']);
  });

  it('refuses a cursor sent with another query', async () => {
    const first = await service().query(ADMIN, { ...VMS, ...LAST_MONTH, view: 'events', limit: 1 });

    await expect(service().query(ADMIN, { ...VMS, start: AUG_START, end: AUG_END + 1, view: 'events', limit: 1, cursor: first.next_cursor }))
      .rejects.toThrow('cursor does not belong to this query');
  });

  it('refuses a window that ends before it starts', async () => {
    await expect(service().query(ADMIN, { ...VMS, start: AUG_END, end: AUG_START })).rejects.toThrow('end must be after start');
  });

  it("keeps NG's raw values beside the values NG formats, so two values that print alike stay two", async () => {
    const answer = await service().query(ADMIN, { item_ids: ['vm-1'], ...LAST_MONTH, view: 'events', properties: ['memory'] });

    const [memory] = answer.items as any[];
    expect([memory.old_value, memory.new_value, memory.unit]).toEqual(['4294967296', '8589934592', 'bytes']);
    expect(memory.new_display).toBe(UnitUtil.formatSI(8589934592, 2, false, { shortcut: 'B', unit: 'bytes' }));
  });
});

describe('ConfigurationChangesPublicService: what is asked and what NG can say', () => {
  it('reads only the changes of a property asked, never the creation of the object', async () => {
    const answer = await service().query(ADMIN, { ...VMS, ...LAST_MONTH, properties: ['memory', 'no_such_key'] });

    expect((answer.items as any[]).map((row) => [row.label, row.events])).toEqual([['app02', 2], ['app01', 1], ['secret01', 1]]);
    expect(answer.history.properties_not_tracked).toEqual(['no_such_key']);
  });

  it('refuses properties together with event kinds that leave property changes out', async () => {
    await expect(service().query(ADMIN, { ...VMS, ...LAST_MONTH, properties: ['memory'], event_kinds: ['item_created'] }))
      .rejects.toThrow('properties narrow property changes only');
  });

  it('says a window reaching before the records or past the retention is partial, and never full', async () => {
    mockSettings.GLOB_CONF_CHANGES_RETENTION = '30';
    const old = await service().query(ADMIN, { ...VMS, start: Date.UTC(2026, 5, 1), end: Date.UTC(2026, 6, 1) });
    expect(old.history.coverage).toBe('partial');
    expect(old.history.gaps).toEqual(['before_records_begin', 'past_retention']);
    expect(old.history.retention_days).toBe(30);

    delete mockSettings.GLOB_CONF_CHANGES_RETENTION;
    const recent = await service().query(ADMIN, { ...VMS, start: Date.UTC(2026, 7, 20), end: Date.UTC(2026, 7, 21) });
    expect([recent.history.coverage, recent.history.gaps, recent.history.retention_days]).toEqual(['unknown', [], null]);
  });

  it('names the kinds of the scope NG does not track, so no record is not said as no change', async () => {
    item('p-1', 'lpar01', 'power', 'lpar');

    const answer = await service().query(ADMIN, { item_ids: ['p-1'], ...LAST_MONTH });

    expect(answer.items).toEqual([]);
    expect(answer.history.untracked).toEqual([{ hw_type: 'power', subsystem: 'lpar' }]);
    expect(answer.history.tracked).toEqual([]);
  });
});

describe('the internal tracker keeps its own formatting', () => {
  it('formats a tracked value as it always did', () => {
    const architecture = { vmware: { vm: { memory: { label: 'Memory', unit: 'bytes' } } } } as never;

    expect(trackedValueText(architecture, 'vmware', 'vm', 'memory', '17179869184')).toBe(UnitUtil.formatSI(17179869184, 2, false, { shortcut: 'B', unit: 'bytes' }));
    expect(trackedValueText(architecture, 'vmware', 'vm', 'other', 'x')).toBe('x');
    expect(trackedValueText(architecture, 'vmware', 'vm', 'memory', null)).toBe('');
  });
});

describe('the request of the public door', () => {
  const valid = { start: AUG_START, end: AUG_END };

  it.each([
    ['an empty list of ids', { ...valid, item_ids: [] }],
    ['no way to name the objects', { ...valid }],
    ['two ways at once', { ...valid, all: true, subject: { hw_type: 'vmware' } }],
    ['an empty subject', { ...valid, subject: {} }],
    ['a creation asked as a property', { ...valid, all: true, properties: ['Item Created'] }],
  ])('refuses %s instead of reading everything', (_why, body) => {
    expect(CHANGES_BODY_SCHEMA.validate(body).error).toBeDefined();
  });

  it('takes one way to name the objects', () => {
    expect(CHANGES_BODY_SCHEMA.validate({ ...valid, all: true }).error).toBeUndefined();
    expect(CHANGES_BODY_SCHEMA.validate({ ...valid, subject: { hw_type: 'vmware', subsystem: 'vm' }, view: 'events', limit: 10 }).error).toBeUndefined();
  });
});
